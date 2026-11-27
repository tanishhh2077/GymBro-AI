# Native lifecycle integration

Android appearance reads and writes have a two-second bridge deadline. A missing
or rejected response uses the local mirror/System or requested session choice
with the storage-unavailable notice. Late answers cannot change the selection.
The native plugin exposes a read-only in-memory preference snapshot before page
navigation; the HTML bootstrap and React's initial selection both use it to
avoid a stale localStorage theme on first paint. This snapshot contains no
workout or media data and performs no storage operations when JavaScript reads it.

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
