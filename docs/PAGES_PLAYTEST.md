# GitHub Pages playtesting and updates

## Play an experimental dealer

Open AlanBlox on its existing GitHub Pages site. From the main menu or normal game, open **Settings → Developer Mode → Open Gameplay Lab**. The lab also opens directly from the project URL.

- **Playtest settings** offers V2, V3, V4 A/B/C, Balanced, Generous, Very Generous, Custom, and Clear Priority V1. Pick a random seed or enter a fixed 16-digit hexadecimal seed. Custom uses three whole-number objective weights totaling 100 and a separate opportunistic acceptance percentage.
- **Start playtest** opens the stationary Classic board with the selected dealer. **Playtest settings** reopens the lab controls. Diagnostics start hidden. Use **Main menu** to return to normal AlanBlox.
- To share a run, open **Playtest settings → Download report**. On iPhone, open the download from Safari or Files and use Share. The JSON includes the run seed, dealer configuration, moves, deals, build and counters. The lab resumes the current tab’s run on reload. Download before closing the tab for a durable copy.
- The lab uses a separate tab-local save and statistics. Use **Clear Priority V1** to test the current Classic dealer with a fixed seed. Use **V2** for the existing lab comparison. Production **Random** uses its own pinned V2 stream and a separate save. Diagnostics show generation priority, search results, work limits, fallback reason and compute time when enabled. Production Classic and Random scores, achievements, material unlocks and backups stay separate from lab play.

[Open the Gameplay Lab](https://bananami1kshake.github.io/AlanBlast/tools/gameplay-lab.html)

## Record performance on iPhone

From Classic or Random, follow **Settings → Developer Mode → Live performance diagnostics**. The **Performance Lab** is also available from the menu’s Developer Mode for isolated comparisons. Both tools export local reports. [Device instructions and interpretation](phase-9-3-0/DIAGNOSIS.md)

## Update an installed iPhone PWA

1. Go online and open **Settings → Build and updates**. Tap **Check for updates**, then **Install update** when offered. The current app window reloads when the new worker takes control.
2. If upgrading from an older build without that button, close the AlanBlox Home Screen app and any Safari tabs on the project, then reopen it. Repeat after the download if needed.
3. Check for **0.8.0-rc.8** and its build commit in Settings. Leave the Home Screen icon and website data in place. The former Classic save and personal best appear under **Random**. The new **Classic** begins with an independent record.
4. Test offline after installation. Check first and later refills, drops at the edges, background/resume mid-tray and mid-refill, and reporting from the installed app. Check both endless records along with Adventure and Daily.

## Deployment and rollback

GitHub Pages serves the existing project path from `main`. The visible build commit identifies the application source commit listed in `js/build-info.js`. The following metadata commit records that ID, so it differs from the final integration merge SHA even though it identifies the application code.

Run `npm run verify:release` and `npm run verify:input` on the integrated tree before pushing. A change to a cached asset also requires an app-shell revision in `sw.js`. Keep the hosted Gameplay Lab module graph in its cache list so it can start and deal offline after the app shell has installed.

The release before Phase 9.3.1 is `101738d7163b993e566381d45771eb24883fc88a`. Both endless save slots are compatible with that build. To roll back from the integration, use `git revert -m 1 <integration-merge-sha>` on a branch from current `main`. Test the result before pushing it forward. The revert leaves saved games, settings and older run data in the browser. If intervening releases changed the shell, use a fresh cache revision for the rollback. A worker generation without the update message may finish activating after all app windows close.
