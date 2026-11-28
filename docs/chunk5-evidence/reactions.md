# Chunk 5 — 30 minutes of play at 20 fps, 36,000 samples

Seed `7`, continuous mode, production renderer on a native canvas.
108,000 ticks at 60 Hz = **30 minutes**; a state read every 3 ticks = **20 fps**, 36,000 samples.

## What actually happened

* Playtime surveyed: **1799.95 s** (30.0 min)
* Levels cleared: **112** (reached L113 at ? s)
* Hits taken: **7**
* Run ended: **no** — survived the full session

## The ten new verbs — when each first spoke

| verb | first seen | samples live | on kinds | levels | why it exists |
|---|---|---|---|---|---|
| **RUSH** | 3.8 s | 6,295 | fang | 1–30, 34–36, 38–68 +1 more (107 levels) | — |
| **RING** | 14.3 s | 199 | pulse | 2, 5, 15 +10 more (17 levels) | — |
| **SHOT** | 18.2 s | 1,471 | prism | 3–4, 7–10, 13–15 +24 more (51 levels) | — |
| **SLAM** | 24.7 s | 756 | bastion | 3, 8, 12–13 +24 more (32 levels) | — |
| **BLINK** | 55.5 s | 1,534 | rift | 6, 8, 12 +26 more (61 levels) | — |
| **ECHO** | 59.0 s | 150 | rift | 6, 18, 20 +8 more (14 levels) | — |
| **FEINT** | 60.3 s | 171 | fang | 6–7, 9–10, 12 +15 more (36 levels) | — |
| **REFOCUS** | 73.0 s | 94 | prism | 7, 10, 19 +8 more (11 levels) | — |
| **ARC** | 80.5 s | 165 | lobber | 8, 22, 26–27 +7 more (12 levels) | lobs over cover — answers a player who camps behind furniture |
| **VOLLEY** | 105.7 s | 447 | crown | 10, 15, 20 +8 more (11 levels) | — |
| **REGARD** | 110.0 s | 43 | crown | 10, 55 | — |
| **GAUNTLET** | 151.1 s | 79 | warden | 12, 36, 108 | warden phase 1 — a lane pattern to run |
| **LATTICE** | 153.8 s | 69 | warden | 12, 36, 108 | warden phase 2 — a tile grid that closes |
| **FINALCUT** | 158.9 s | 123 | warden | 12, 36, 84, 96, 108 | — |
| **REFLECT** | 222.1 s | 200 | mirror | 15, 23, 26 +6 more (10 levels) | the Mirror raises a front shield; cutting it comes back at you |
| **SWIPE** | 246.9 s | 132 | fork | 16, 39, 44, 49, 59, 74, 94, 104 | — |
| **LINE** | 331.8 s | 156 | snare | 20, 36, 42, 45, 49, 56, 57, 59 | a harpoon lane; the threat is a line, not a circle |
| **REEL** | 335.4 s | 38 | snare | 20, 42, 45, 56, 57 | pulls you toward the Snare — costs position, not health |
| **BRACE** | 337.2 s | 32 | bastion | 20, 58, 90, 101 | — |
| **CRUSH** | 338.6 s | 188 | well | 20–21, 33, 38 +10 more (15 levels) | — |
| **SHELL** | 378.3 s | 32 | lobber | 22, 43, 85, 86 | the Lobber gives ground when cut, so pressing it is rewarded |
| **CHORUS** | 533.8 s | 104 | warden | 36, 84, 96, 108 | warden phase 3 — simultaneous rays, read the gaps |
| **DRUM** | 750.8 s | 8 | pulse | 47 | — |
| **TURN** | 815.2 s | 8 | mirror | 50 | the Mirror turns to face the side you last cut from |
| **REVERSE** | 1524.3 s | 7 | well | 95 | — |

**All ten new verbs were seen.** Every role's full kit spoke on screen.

## The four new roles — did they show up and what did they do

| role | first seen | alive in samples | max at once | levels | silhouette |
|---|---|---|---|---|---|
| **Lobber** | 74.3 s | 4,110 | 2 | 8, 15, 17 +17 more (27 levels) | Dome |
| **Snare** | 85.8 s | 3,263 | 2 | 9, 16–18, 20 +15 more (24 levels) | Barb |
| **Mirror** | 103.8 s | 4,911 | 3 | 10, 15, 17 +20 more (32 levels) | Pane |
| **Warden** | 149.6 s | 1,276 | 1 | 12, 24, 36 +6 more (9 levels) | Crown |


## Cause → reaction, in order

Every row is a state change the sampler can attribute to a cause. This is the whole point of running at 20 fps rather than skimming: the sampler sees the verb BEFORE the consequence, so the pair is recorded together.

| t (s) | level | cause | reaction |
|---|---|---|---|
| 3.8 | 1 | fang opens RUSH | intent band shown, player must answer |
| 9.2 | 2 | all bodies defeated | level 1→2 |
| 14.3 | 2 | pulse opens RING | intent band shown, player must answer |
| 15.8 | 3 | all bodies defeated | level 2→3 |
| 18.2 | 3 | prism opens SHOT | intent band shown, player must answer |
| 24.7 | 3 | bastion opens SLAM | intent band shown, player must answer |
| 32.2 | 4 | all bodies defeated | level 3→4 |
| 42.8 | 5 | all bodies defeated | level 4→5 |
| 52.1 | 6 | all bodies defeated | level 5→6 |
| 55.5 | 6 | rift opens BLINK | intent band shown, player must answer |
| 59.0 | 6 | rift opens ECHO | intent band shown, player must answer |
| 60.3 | 6 | fang opens FEINT | intent band shown, player must answer |
| 60.7 | 7 | all bodies defeated | level 6→7 |
| 73.0 | 7 | prism opens REFOCUS | intent band shown, player must answer |
| 74.3 | 8 | all bodies defeated | level 7→8 |
| 74.3 | 8 | lobber enters the field | Lobber live at level 8 |
| 80.5 | 8 | lobber opens ARC | intent band shown, player must answer |
| 85.8 | 9 | all bodies defeated | level 8→9 |
| 85.8 | 9 | snare enters the field | Snare live at level 9 |
| 103.8 | 10 | all bodies defeated | level 9→10 |
| 103.8 | 10 | mirror enters the field | Mirror live at level 10 |
| 105.7 | 10 | crown opens VOLLEY | intent band shown, player must answer |
| 110.0 | 10 | crown opens REGARD | intent band shown, player must answer |
| 127.0 | 11 | all bodies defeated | level 10→11 |
| 135.0 | 12 | all bodies defeated | level 11→12 |
| 149.6 | 12 | warden enters the field | Warden live at level 12 |
| 151.1 | 12 | warden opens GAUNTLET | intent band shown, player must answer |
| 153.8 | 12 | warden opens LATTICE | intent band shown, player must answer |
| 158.9 | 12 | warden opens FINALCUT | intent band shown, player must answer |
| 163.4 | 13 | all bodies defeated | level 12→13 |
| 185.7 | 14 | all bodies defeated | level 13→14 |
| 208.0 | 15 | all bodies defeated | level 14→15 |
| 222.1 | 15 | mirror opens REFLECT | intent band shown, player must answer |
| 232.6 | 16 | all bodies defeated | level 15→16 |
| 246.9 | 16 | fork opens SWIPE | intent band shown, player must answer |
| 255.9 | 17 | all bodies defeated | level 16→17 |
| 272.0 | 18 | all bodies defeated | level 17→18 |
| 293.3 | 19 | all bodies defeated | level 18→19 |
| 319.9 | 20 | all bodies defeated | level 19→20 |
| 331.8 | 20 | snare opens LINE | intent band shown, player must answer |
| 335.4 | 20 | snare opens REEL | intent band shown, player must answer |
| 337.2 | 20 | bastion opens BRACE | intent band shown, player must answer |
| 338.6 | 20 | well opens CRUSH | intent band shown, player must answer |
| 344.4 | 21 | all bodies defeated | level 20→21 |
| 363.1 | 22 | all bodies defeated | level 21→22 |
| 378.3 | 22 | lobber opens SHELL | intent band shown, player must answer |
| 384.6 | 23 | all bodies defeated | level 22→23 |
| 399.1 | 23 | contact/hazard | hp 3→2 |
| 405.0 | 24 | all bodies defeated | level 23→24 |
| 418.8 | 25 | all bodies defeated | level 24→25 |
| 426.3 | 26 | all bodies defeated | level 25→26 |
| 433.9 | 27 | all bodies defeated | level 26→27 |
| 450.1 | 28 | all bodies defeated | level 27→28 |
| 462.5 | 29 | all bodies defeated | level 28→29 |
| 474.9 | 30 | all bodies defeated | level 29→30 |
| 481.0 | 31 | all bodies defeated | level 30→31 |
| 485.7 | 32 | all bodies defeated | level 31→32 |
| 491.1 | 33 | all bodies defeated | level 32→33 |
| 497.6 | 34 | all bodies defeated | level 33→34 |
| 504.2 | 35 | all bodies defeated | level 34→35 |
| 512.7 | 36 | all bodies defeated | level 35→36 |
| 533.8 | 36 | warden opens CHORUS | intent band shown, player must answer |
| 542.8 | 37 | all bodies defeated | level 36→37 |
| 550.6 | 38 | all bodies defeated | level 37→38 |
| 564.5 | 39 | all bodies defeated | level 38→39 |
| 591.3 | 40 | all bodies defeated | level 39→40 |
| 601.6 | 41 | all bodies defeated | level 40→41 |
| 626.9 | 42 | all bodies defeated | level 41→42 |
| 649.5 | 43 | all bodies defeated | level 42→43 |
| 673.6 | 44 | all bodies defeated | level 43→44 |
| 700.2 | 45 | all bodies defeated | level 44→45 |
| 715.9 | 46 | all bodies defeated | level 45→46 |
| 740.1 | 47 | all bodies defeated | level 46→47 |
| 750.8 | 47 | pulse opens DRUM | intent band shown, player must answer |
| 756.8 | 48 | all bodies defeated | level 47→48 |
| 775.1 | 49 | all bodies defeated | level 48→49 |
| 799.6 | 50 | all bodies defeated | level 49→50 |
| 806.2 | 50 | contact/hazard | hp 3→2 |
| 815.2 | 50 | mirror opens TURN | intent band shown, player must answer |
| 827.5 | 51 | all bodies defeated | level 50→51 |
| 833.9 | 52 | all bodies defeated | level 51→52 |
| 842.7 | 53 | all bodies defeated | level 52→53 |
| 857.0 | 54 | all bodies defeated | level 53→54 |
| 881.3 | 55 | all bodies defeated | level 54→55 |
| 903.4 | 56 | all bodies defeated | level 55→56 |
| 915.1 | 57 | all bodies defeated | level 56→57 |
| 929.4 | 58 | all bodies defeated | level 57→58 |
| 947.3 | 59 | all bodies defeated | level 58→59 |
| 957.9 | 60 | all bodies defeated | level 59→60 |
| 967.0 | 61 | all bodies defeated | level 60→61 |
| 980.1 | 62 | all bodies defeated | level 61→62 |
| 989.0 | 63 | all bodies defeated | level 62→63 |
| 1012.2 | 64 | all bodies defeated | level 63→64 |
| 1016.5 | 64 | contact/hazard | hp 3→2 |
| 1024.0 | 65 | all bodies defeated | level 64→65 |
| 1033.7 | 66 | all bodies defeated | level 65→66 |
| 1041.0 | 67 | all bodies defeated | level 66→67 |
| 1052.2 | 68 | all bodies defeated | level 67→68 |
| 1076.2 | 69 | all bodies defeated | level 68→69 |
| 1086.0 | 70 | all bodies defeated | level 69→70 |
| 1096.4 | 71 | all bodies defeated | level 70→71 |
| 1117.9 | 72 | all bodies defeated | level 71→72 |
| 1137.9 | 73 | all bodies defeated | level 72→73 |
| 1158.2 | 74 | all bodies defeated | level 73→74 |
| 1188.0 | 75 | all bodies defeated | level 74→75 |
| 1197.6 | 76 | all bodies defeated | level 75→76 |
| 1211.9 | 77 | all bodies defeated | level 76→77 |
| 1230.9 | 78 | all bodies defeated | level 77→78 |
| 1241.1 | 78 | contact/hazard | hp 3→2 |
| 1251.9 | 79 | all bodies defeated | level 78→79 |
| 1260.8 | 80 | all bodies defeated | level 79→80 |
| 1270.0 | 81 | all bodies defeated | level 80→81 |
| 1279.2 | 82 | all bodies defeated | level 81→82 |
| 1289.5 | 83 | all bodies defeated | level 82→83 |
| 1304.5 | 84 | all bodies defeated | level 83→84 |
| 1324.8 | 85 | all bodies defeated | level 84→85 |
| 1349.8 | 86 | all bodies defeated | level 85→86 |
| 1361.6 | 87 | all bodies defeated | level 86→87 |
| 1381.0 | 88 | all bodies defeated | level 87→88 |
| 1389.8 | 89 | all bodies defeated | level 88→89 |
| 1415.5 | 90 | all bodies defeated | level 89→90 |
| 1436.7 | 91 | all bodies defeated | level 90→91 |
| 1455.1 | 92 | all bodies defeated | level 91→92 |
| 1473.7 | 93 | all bodies defeated | level 92→93 |
| 1496.0 | 94 | all bodies defeated | level 93→94 |
| 1503.4 | 94 | contact/hazard | hp 3→2 |
| 1509.0 | 95 | all bodies defeated | level 94→95 |
| 1524.3 | 95 | well opens REVERSE | intent band shown, player must answer |
| 1528.1 | 96 | all bodies defeated | level 95→96 |
| 1546.2 | 97 | all bodies defeated | level 96→97 |
| 1560.5 | 98 | all bodies defeated | level 97→98 |
| 1570.5 | 99 | all bodies defeated | level 98→99 |
| 1581.1 | 100 | all bodies defeated | level 99→100 |
| 1606.2 | 101 | all bodies defeated | level 100→101 |
| 1632.5 | 102 | all bodies defeated | level 101→102 |
| 1650.6 | 103 | all bodies defeated | level 102→103 |
| 1661.5 | 104 | all bodies defeated | level 103→104 |
| 1666.1 | 104 | contact/hazard | hp 3→2 |
| 1686.0 | 105 | all bodies defeated | level 104→105 |
| 1702.7 | 106 | all bodies defeated | level 105→106 |
| 1713.5 | 107 | all bodies defeated | level 106→107 |
| 1733.5 | 108 | all bodies defeated | level 107→108 |
| 1758.3 | 109 | all bodies defeated | level 108→109 |
| 1760.7 | 109 | contact/hazard | hp 3→2 |
| 1766.5 | 110 | all bodies defeated | level 109→110 |
| 1777.2 | 111 | all bodies defeated | level 110→111 |
| 1784.4 | 112 | all bodies defeated | level 111→112 |
| 1797.3 | 113 | all bodies defeated | level 112→113 |

## Per-level read

| level | samples | new roles present | verbs seen |
|---|---|---|---|
| 1 | 185 | — | RUSH |
| 2 | 132 | — | RUSH, RING |
| 3 | 328 | — | SHOT, RUSH, SLAM |
| 4 | 210 | — | SHOT, RUSH |
| 5 | 187 | — | RUSH, RING |
| 6 | 173 | — | RUSH, BLINK, ECHO, FEINT |
| 7 | 271 | — | RUSH, SHOT, FEINT, REFOCUS |
| 8 | 231 | lobber | RUSH, BLINK, SHOT, ARC, SLAM |
| 9 | 360 | snare | SHOT, RUSH, FEINT |
| 10 | 463 | mirror | VOLLEY, SHOT, RUSH, REGARD, REFOCUS, FEINT |
| 11 | 161 | — | RUSH |
| 12 | 567 | warden | RUSH, BLINK, FEINT, SLAM, GAUNTLET, LATTICE, FINALCUT |
| 13 | 447 | — | SHOT, RUSH, SLAM |
| 14 | 445 | — | RUSH, BLINK, SHOT |
| 15 | 492 | mirror, lobber | RUSH, VOLLEY, SLAM, RING, REFLECT, SHOT |
| 16 | 466 | snare | RUSH, BLINK, SWIPE |
| 17 | 323 | snare, lobber, mirror | RUSH, BLINK, FEINT, SHOT |
| 18 | 424 | snare | RUSH, BLINK, ECHO, SLAM, FEINT |
| 19 | 533 | — | BLINK, RUSH, SHOT, RING, REFOCUS |
| 20 | 491 | snare, mirror | VOLLEY, RUSH, SLAM, BLINK, LINE, ECHO, REEL, BRACE, CRUSH |
| 21 | 374 | mirror | RUSH, BLINK, FEINT, CRUSH |
| 22 | 430 | lobber | SHOT, RUSH, FEINT, ARC, SHELL |
| 23 | 407 | mirror, lobber | SHOT, RUSH, BLINK, REFLECT, FEINT, ECHO |
| 24 | 275 | warden | RUSH |
| 25 | 151 | mirror | SHOT, RUSH |
| 26 | 153 | mirror, lobber | REFLECT, RUSH, ARC |
| 27 | 324 | lobber | SHOT, BLINK, RUSH, ARC |
| 28 | 247 | lobber | RUSH, BLINK |
| 29 | 247 | — | RUSH, BLINK, FEINT |
| 30 | 124 | — | RUSH, RING |
| 31 | 93 | lobber | — |
| 32 | 107 | mirror | SHOT |
| 33 | 132 | snare | CRUSH |
| 34 | 131 | mirror | RUSH |
| 35 | 171 | — | SLAM, RUSH |
| 36 | 600 | snare, warden | RUSH, BLINK, LINE, ECHO, FEINT, GAUNTLET, LATTICE, CHORUS, FINALCUT |
| 37 | 158 | mirror | BLINK, SHOT |
| 38 | 277 | — | RUSH, SLAM, BLINK, CRUSH |
| 39 | 536 | — | SLAM, RUSH, BLINK, SHOT, SWIPE, RING |
| 40 | 206 | mirror | VOLLEY, RUSH |

## Files

* `session.json` — all 36,000 samples, every reaction, the aggregates.
* `verbs.png` — first frame of each new verb on each kind.
* `roster.png` — each new role alive on screen.
* `causemap.png` — which verb was live at each sampled moment.