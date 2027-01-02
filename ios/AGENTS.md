# iOS native wrapper

Inherit [root guidance](../AGENTS.md); scope is D-022 and the mobile design/plan.

- This project embeds the shared React build; keep analysis and interface logic
  in `src/`. Do not introduce a separate Swift analyzer or video upload path.
- Preserve `com.gymbroai.app` / Sorma identity. No signing team, credentials,
  provisioning profile, store submission or paid build service in this prototype.
- Use `npm run mobile:sync` from the root after shared changes. `App/App/public`
  and generated Capacitor config are ignored copies: do not edit or put guidance,
  footage or personal information inside them.
- `App/App/HealthPlugin.swift` only reads Apple Health and hands the records to the
  web code; what they mean is worked out in `src/core/health.ts`. Asking for another
  kind of record needs the purpose text in `Info.plist` to stay true.
- `App/App/MitraPlugin.swift` asks Apple's on-device AI and keeps a pasted key in the
  keychain. What the AI is told and what its answer may do is in `src/core/mitraMind.ts`;
  the fields of `MitraAnswer` and `ANSWER_SCHEMA` must match. Keep Capacitor's log off:
  it would print the key and Health records.
- `App/App/SignInPlugin.swift` keeps the sign-in in the keychain; when it is read, written
  and removed is in `src/mobile/signInStorage.ts`. Keychain entries stay "ThisDeviceOnly".
- Capacitor manages `App/CapApp-SPM/Package.swift`; change plugin dependencies
  through the root package manifest and sync, not by hand-editing that package.
- This top-level guidance covers generated native subdirectories. Do not add
  Markdown inside the Xcode asset catalog or copied web assets.
- Windows source generation is not native compilation. Record macOS/Xcode,
  simulator launch and signed physical-device verification separately.
