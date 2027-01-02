# Native lifecycle integration

The app has one black look, so `useNativeAppearance` only asks Android for light
icons on its system bars. The Android plugin still holds the read and write
methods of the earlier Light/Dark choice; nothing calls them.

`signInStorage.ts` keeps the sign-in in the iPhone's keychain and moves an older one
over. The web version and Android keep it in web storage, where Supabase puts it.

`workoutBackupExport.ts` handles Task18's manual JSON downloads and native
cache/share-sheet export. Filesystem 8.1.5 and Share 8.0.3 are pinned. Successful
native handoff files stay in OS-managed cache for recipient access. Failed exports
attempt cleanup. Browser object URLs expire after download admission. Native
file-saving behavior needs the coordinated physical-phone test.

Android can resolve a cancelled share after the activity stops without naming
a recipient. That outcome is unconfirmed: the panel shows that files may not
have been saved and keeps marks unsaved. Its cache files remain available in
case a recipient did read them; ordinary write/share failures still attempt cleanup.

All native export formats share `Directory.Cache/gymbro-exports/`, creating
missing parent directories on write. Android's FileProvider allows only this
subdirectory; iOS uses the same adapter path. Failed exports delete only their
own randomized file. On Android upgrade, pending URIs from the former roots need
a fresh export; old cache files are not migrated or deleted. See the
[Android sharing boundary](../../android/README.md).

`nativeLifecycle.ts` connects native background events to video pausing and the
existing store's cancellation path. iOS uses `pause` (did enter background), so
temporary inactivity such as Control Center does not trigger cancellation.
Android uses `appStateChange` false (activity stopped); its earlier `pause` event
does not trigger cancellation. App composition owns registration and cleanup.
Browser sessions do not register; returning to the foreground does not
automatically restart playback or processing.

Completed clips stay in memory until removal or process termination. This is not
persistent storage. Contract tests fake the native bridge and media APIs; device
background/file-picker behavior still needs real platform verification.
