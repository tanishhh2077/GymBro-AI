import Foundation
import Capacitor
import HealthKit

/// Reads Apple Health for the app's web screens. It never writes to Health, saves nothing and sends nothing:
/// every answer goes back to the screen that asked. What the values mean is decided in `src/core/health.ts`.
@objc(HealthPlugin)
public class HealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthPlugin"
    public let jsName = "Health"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise)
    ]

    private let store = HKHealthStore()

    /// How one number a day is made from a kind of record.
    private struct Daily {
        let name: String
        let type: HKQuantityType
        let unit: HKUnit
        let options: HKStatisticsOptions
    }

    private static let daily: [Daily] = {
        let perMinute = HKUnit.count().unitDivided(by: .minute())
        let oxygen = HKUnit.literUnit(with: .milli).unitDivided(by: HKUnit.gramUnit(with: .kilo).unitMultiplied(by: .minute()))
        var kinds: [(String, HKQuantityTypeIdentifier, HKUnit, HKStatisticsOptions)] = [
            ("steps", .stepCount, .count(), .cumulativeSum),
            ("activeEnergy", .activeEnergyBurned, .kilocalorie(), .cumulativeSum),
            ("exerciseMinutes", .appleExerciseTime, .minute(), .cumulativeSum),
            ("walkRunDistance", .distanceWalkingRunning, .meter(), .cumulativeSum),
            ("cycleDistance", .distanceCycling, .meter(), .cumulativeSum),
            ("swimDistance", .distanceSwimming, .meter(), .cumulativeSum),
            ("restingHeartRate", .restingHeartRate, perMinute, .discreteAverage),
            ("walkingHeartRate", .walkingHeartRateAverage, perMinute, .discreteAverage),
            ("heartRateVariability", .heartRateVariabilitySDNN, .secondUnit(with: .milli), .discreteAverage),
            ("vo2Max", .vo2Max, oxygen, .discreteAverage),
            ("bloodOxygen", .oxygenSaturation, .percent(), .discreteAverage),
            ("breathingRate", .respiratoryRate, perMinute, .discreteAverage),
            ("weight", .bodyMass, .gramUnit(with: .kilo), .mostRecent),
            ("bodyFat", .bodyFatPercentage, .percent(), .mostRecent),
            ("energyEaten", .dietaryEnergyConsumed, .kilocalorie(), .cumulativeSum),
            ("protein", .dietaryProtein, .gram(), .cumulativeSum),
            ("carbohydrate", .dietaryCarbohydrates, .gram(), .cumulativeSum),
            ("fat", .dietaryFatTotal, .gram(), .cumulativeSum),
            ("water", .dietaryWater, .literUnit(with: .milli), .cumulativeSum)
        ]
        if #available(iOS 16.0, *) {
            kinds.append(("heartRateRecovery", .heartRateRecoveryOneMinute, perMinute, .discreteAverage))
            kinds.append(("wristTemperature", .appleSleepingWristTemperature, .degreeCelsius(), .discreteAverage))
        }
        if #available(iOS 17.0, *) {
            kinds.append(("daylight", .timeInDaylight, .minute(), .cumulativeSum))
        }
        return kinds.compactMap { name, identifier, unit, options in
            HKObjectType.quantityType(forIdentifier: identifier).map { Daily(name: name, type: $0, unit: unit, options: options) }
        }
    }()

    private static let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis)
    private static let mindful = HKObjectType.categoryType(forIdentifier: .mindfulSession)
    private static let heartRate = HKObjectType.quantityType(forIdentifier: .heartRate)

    private static var wanted: Set<HKObjectType> {
        var types = Set<HKObjectType>(daily.map { $0.type })
        types.insert(HKObjectType.workoutType())
        for type in [sleep, mindful] as [HKObjectType?] { if let type = type { types.insert(type) } }
        // Only for the average of a workout.
        if let heartRate = heartRate { types.insert(heartRate) }
        return types
    }

    /// Whether this device has Health and whether the person has already been asked. iOS never says what they answered.
    @objc func state(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["available": false, "asked": false])
            return
        }
        store.getRequestStatusForAuthorization(toShare: [], read: Self.wanted) { status, error in
            if let error = error { Self.refuse(call, error); return }
            call.resolve(["available": true, "asked": status == .unnecessary])
        }
    }

    /// Shows Apple's permission sheet when something in it has not been asked about yet.
    @objc func ask(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("This device has no Apple Health.", "UNAVAILABLE")
            return
        }
        DispatchQueue.main.async {
            self.store.requestAuthorization(toShare: nil, read: Self.wanted) { done, error in
                if let error = error { Self.refuse(call, error); return }
                if done { call.resolve() } else { call.reject("Apple Health did not ask.", "FAILED") }
            }
        }
    }

    /// Everything from `days` days ago until now. A kind that could not be read is named in `failed`.
    @objc func read(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("This device has no Apple Health.", "UNAVAILABLE")
            return
        }
        let days = min(max(call.getInt("days") ?? 90, 1), 400)
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        let now = Date(), today = calendar.startOfDay(for: now)
        guard let from = calendar.date(byAdding: .day, value: -(days - 1), to: today) else {
            call.reject("The dates could not be worked out.", "FAILED")
            return
        }

        // Health answers on its own queues; the results are gathered on one.
        let gather = DispatchQueue(label: "health.read"), group = DispatchGroup()
        var daily: [String: [[String: Any]]] = [:], lists: [String: [[String: Any]]] = [:], failed: [String] = [], asked = 0, last: Error?, locked: Error?
        func keep(_ name: String, _ error: Error?, _ work: @escaping () -> Void) {
            gather.async {
                asked += 1
                if let error = error, !Self.meansNothing(error) {
                    failed.append(name)
                    last = error
                    if (error as? HKError)?.code == .errorDatabaseInaccessible { locked = error }
                } else { work() }
                group.leave()
            }
        }

        let inRange = HKQuery.predicateForSamples(withStart: from, end: now, options: [])
        for kind in Self.daily {
            group.enter()
            // Health's own totals, so steps counted by both a phone and a watch count once.
            let query = HKStatisticsCollectionQuery(quantityType: kind.type, quantitySamplePredicate: inRange, options: kind.options,
                                                    anchorDate: today, intervalComponents: DateComponents(day: 1))
            query.initialResultsHandler = { _, result, error in
                var rows: [[String: Any]] = []
                result?.enumerateStatistics(from: from, to: now) { day, _ in
                    let quantity = kind.options.contains(.cumulativeSum) ? day.sumQuantity()
                        : kind.options.contains(.mostRecent) ? day.mostRecentQuantity() : day.averageQuantity()
                    if let quantity = quantity {
                        rows.append(["at": Self.milliseconds(day.startDate), "value": quantity.doubleValue(for: kind.unit)])
                    }
                }
                keep(kind.name, error) { daily[kind.name] = rows }
            }
            store.execute(query)
        }

        // A night belongs to the morning it ends on, so the first one may start the day before.
        let evening = calendar.date(byAdding: .day, value: -1, to: from) ?? from
        func list(_ name: String, _ type: HKSampleType?, since start: Date, _ row: @escaping (HKSample) -> [String: Any]?) {
            guard let type = type else { return }
            group.enter()
            let newest = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)
            let range = HKQuery.predicateForSamples(withStart: start, end: now, options: [])
            store.execute(HKSampleQuery(sampleType: type, predicate: range, limit: 20_000, sortDescriptors: [newest]) { _, samples, error in
                let rows = (samples ?? []).compactMap(row)
                keep(name, error) { lists[name] = rows }
            })
        }
        list("sleep", Self.sleep, since: evening) { sample in
            guard let sample = sample as? HKCategorySample, let stage = Self.stage(sample.value) else { return nil }
            return Self.span(sample).merging(["stage": stage]) { $1 }
        }
        list("mindful", Self.mindful, since: from, Self.span)
        list("workouts", HKObjectType.workoutType(), since: from) { sample in
            guard let workout = sample as? HKWorkout else { return nil }
            return Self.describe(workout)
        }

        group.notify(queue: gather) {
            // A locked iPhone keeps Health closed, so half an answer then would look like missing days.
            if let locked = locked { Self.refuse(call, locked); return }
            // Nothing at all could be read, as in a copy signed without Health. That is a fault, not an empty library.
            if let last = last, failed.count == asked { Self.refuse(call, last); return }
            call.resolve(["from": Self.milliseconds(from), "readAt": Self.milliseconds(now), "daily": daily,
                          "sleep": lists["sleep"] ?? [], "mindful": lists["mindful"] ?? [], "workouts": lists["workouts"] ?? [], "failed": failed])
        }
    }

    private static func milliseconds(_ date: Date) -> Double { (date.timeIntervalSince1970 * 1000).rounded() }

    private static func span(_ sample: HKSample) -> [String: Any] {
        ["start": milliseconds(sample.startDate), "end": milliseconds(sample.endDate),
         "source": sample.sourceRevision.source.name, "app": sample.sourceRevision.source.bundleIdentifier]
    }

    private static func stage(_ value: Int) -> String? {
        if value == HKCategoryValueSleepAnalysis.inBed.rawValue { return "in-bed" }
        if value == HKCategoryValueSleepAnalysis.awake.rawValue { return "awake" }
        if #available(iOS 16.0, *) {
            switch HKCategoryValueSleepAnalysis(rawValue: value) {
            case .asleepCore: return "light"
            case .asleepDeep: return "deep"
            case .asleepREM: return "rem"
            case .asleepUnspecified: return "asleep"
            default: return nil
            }
        }
        return value == HKCategoryValueSleepAnalysis.asleep.rawValue ? "asleep" : nil
    }

    private static func describe(_ workout: HKWorkout) -> [String: Any] {
        var row = span(workout)
        row["id"] = workout.uuid.uuidString
        row["kind"] = kind(workout.workoutActivityType)
        row["seconds"] = workout.duration
        if #available(iOS 16.0, *) {
            let distances: [HKQuantityTypeIdentifier] = [.distanceWalkingRunning, .distanceCycling, .distanceSwimming]
            let metres = distances.compactMap { workout.statistics(for: HKQuantityType($0))?.sumQuantity()?.doubleValue(for: .meter()) }.max()
            if let metres = metres ?? workout.totalDistance?.doubleValue(for: .meter()) { row["metres"] = metres }
            if let energy = workout.statistics(for: HKQuantityType(.activeEnergyBurned))?.sumQuantity() { row["energy"] = energy.doubleValue(for: .kilocalorie()) }
            if let beats = workout.statistics(for: HKQuantityType(.heartRate))?.averageQuantity() {
                row["heartRate"] = beats.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
            }
        } else {
            if let distance = workout.totalDistance { row["metres"] = distance.doubleValue(for: .meter()) }
            if let energy = workout.totalEnergyBurned { row["energy"] = energy.doubleValue(for: .kilocalorie()) }
        }
        return row
    }

    private static func kind(_ type: HKWorkoutActivityType) -> String {
        switch type {
        case .running: return "run"
        case .walking: return "walk"
        case .hiking: return "hike"
        case .cycling, .handCycling: return "ride"
        case .swimming: return "swim"
        case .rowing, .paddleSports: return "row"
        case .elliptical: return "elliptical"
        case .stairClimbing, .stairs, .stepTraining: return "stairs"
        case .jumpRope: return "jump-rope"
        case .highIntensityIntervalTraining: return "intervals"
        case .mixedCardio, .crossTraining: return "mixed"
        case .traditionalStrengthTraining, .functionalStrengthTraining: return "strength"
        case .coreTraining: return "core"
        case .yoga, .pilates, .flexibility, .mindAndBody, .cooldown, .preparationAndRecovery, .taiChi, .barre: return "mobility"
        case .badminton, .basketball, .cricket, .soccer, .tennis, .tableTennis, .squash, .racquetball, .pickleball, .volleyball,
             .americanFootball, .australianFootball, .baseball, .handball, .hockey, .lacrosse, .rugby, .softball, .boxing, .kickboxing,
             .martialArts, .wrestling, .climbing: return "sport"
        default: return "other"
        }
    }

    /// Nothing recorded and nothing asked yet both read as no records, never as a fault.
    private static func meansNothing(_ error: Error) -> Bool {
        guard let code = (error as? HKError)?.code else { return false }
        return code == .errorNoData || code == .errorAuthorizationNotDetermined
    }

    private static func refuse(_ call: CAPPluginCall, _ error: Error) {
        // An app signed without the Health capability gets this message from iOS, whatever the person does.
        if error.localizedDescription.lowercased().contains("entitlement") {
            call.reject("This copy of the app was signed without Apple Health.", "NOT_SIGNED", error)
        } else if (error as? HKError)?.code == .errorDatabaseInaccessible {
            call.reject("Apple Health is closed while the iPhone is locked.", "LOCKED", error)
        } else {
            call.reject("Apple Health could not be read.", "FAILED", error)
        }
    }
}
