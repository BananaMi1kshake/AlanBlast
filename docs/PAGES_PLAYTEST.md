# GitHub Pages playtesting and updates

## Play an experimental dealer

Open AlanBlox on its existing GitHub Pages site. From the main menu or normal game, open **Settings → Developer Mode → Open Gameplay Lab**. The lab also opens directly from the project URL.

- **Playtest settings** offers V2, V3, V4 A/B/C, Balanced, Generous, Very Generous, and Custom. Pick a random seed or enter a fixed 16-digit hexadecimal seed. Custom uses three whole-number objective weights totaling 100 and a separate opportunistic acceptance percentage.
- **Start playtest** opens the stationary Classic board with the selected dealer. **Playtest settings** reopens the lab controls. Diagnostics start hidden. Use **Main menu** to return to normal AlanBlox.
- To share a run, open **Playtest settings → Download report**. On iPhone, open the download from Safari or Files and use Share. The JSON includes the run seed, dealer configuration, moves, deals, build and counters. The lab resumes the current tab’s run on reload. Download before closing the tab for a durable copy.
- The lab uses a separate tab-local save and statistics. Normal Classic remains on V2. Production scores, achievements, material unlocks and backups are separate from lab play.

[Open the Gameplay Lab](https://bananami1kshake.github.io/AlanBlast/tools/gameplay-lab.html)

## Update an installed iPhone PWA

1. Go online. For the first move from the previous build, close the AlanBlox Home Screen app and any Safari tabs on the project, then reopen the Home Screen app. The prior build lets the browser activate the waiting worker after its open clients close. If the old build is still shown, let it finish downloading, then close and reopen it again.
2. On this build and later compatible builds, open **Settings**, scroll to **Build and updates**, and tap **Check for updates**. When **Install update** appears, tap it. The current app window reloads when a new worker takes control.
3. Check the version and short build commit in Settings. Leave the Home Screen icon and website data in place. Closing the app or installing an update preserves game progress.
4. Test offline once the new app shell finishes installing. Physical-device checks still include an installed iPhone launch, touch placement and frame fit, reload mid-tray, and JSON sharing from the Home Screen app. On Android, verify the same flow in Chrome.

## Deployment and rollback

GitHub Pages serves the existing project path from `main`. The visible build commit identifies the application source commit listed in `js/build-info.js`. The following metadata commit records that ID, so it differs from the final integration merge SHA even though it identifies the application code.

Run `npm run verify:release` and `npm run verify:input` on the integrated tree before pushing. A change to a cached asset also requires an app-shell revision in `sw.js`. Keep the hosted Gameplay Lab module graph in its cache list so it can start and deal offline after the app shell has installed.

The release before this integration is `8e07f042ffd9e142798173b9d6a871c5234bd65d`. To roll back from the integration, use `git revert -m 1 <integration-merge-sha>` on a branch from current `main`. Test the result before pushing it forward. The revert leaves saved games, settings and older run data in the browser. If intervening releases changed the shell, use a fresh cache revision for the rollback. A worker generation without the update message may finish activating after all app windows close.
