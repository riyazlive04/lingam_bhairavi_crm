# TNFRS fire rules: all groups, for approval

Source: TNFRS "Requirements of Fire Safety Installations" (client PDF, 99 pages, 2009), pages 3 to 94. One agent drafted each page range and a second agent checked it against the PDF text. 61 rows, nothing failed, no page missed.

Key: Ext extinguisher, HR hose reel, WR wet riser, DC down-comer, YH yard hydrant, Spr sprinkler, MCP manual call point, Det automatic detection. `*` means required only under the condition shown. Bands: ≥ includes the value, < excludes it.

## 1. What matches today and what does not

- **40 rows** match on what the survey already uses (group, sub-division, height, rooms, built-up area). These can load as active.
- **21 rows (⚠)** need one more fact before the app can tell which row applies:

| Missing fact | Rows | Survey has it? | Fix |
|---|---|---|---|
| Number of floors (G+1, G+2 …) | B1, B2, C1–C4, F1–F3, H2–H4, J1, J2 | Yes: "floors above" | add a floors band to rules |
| Plot area | C1–C5 | Yes: "plot area" | add a plot-area band to rules |
| Beds (yes/no) | C1–C4 | No | new survey question |
| Persons (up to 300 / more) | D1, D2 | No | new survey question |
| Covered area / area of each floor | H1–H4, A11–A13 | No | new survey question |

Rows fixed by the floors and plot bands alone: B1, B2, C5, F1, F3, J1, J2 (7). F2 also has a "covered area" doubt.

## 2. Decisions needed

1. **Load now:** load the 40 matching rows active and the 21 ⚠ rows inactive (kept in the rule list, never matched). Recommended.
2. **Floors and plot-area bands:** add them to the rule table (small engine change; uses survey fields that already exist). Turns 7 ⚠ rows active.
3. **Floor counting:** TNFRS says "Ground + 1 storey". Confirm whether the survey's "floors above" counts the ground floor (G+1 = 2) or not (G+1 = 1). Needed before item 2.
4. **New survey questions** (beds, persons, largest floor area): ask LBE whether they are worth adding; until then those rows stay inactive.
5. **R* items:** shown as "Required (check TNFRS: <condition>)" for the owner to decide, as NBC notes are today. Already built (commit 7169dec).
6. **Document date (2009):** LBE to confirm it is still the current TNFRS requirement.

## 3. All rows

| # | p. | Sub-div | Height | Rooms / Area | Required | Tank UG / Terrace (L) | Pump UG / Terrace (LPM) | Conditions | Missing fact |
|---|---|---|---|---|---|---|---|---|---|
| A1 | 3 | A-1 | <15 m | ≤15 rooms | Ext, Spr* | – / 5,000 | – / – | Spr: Not required. (Note: To be provided if the basement area exceeds 200 m2)<br>Terrace tank: 5,000 liters capacity (if basement is sprinklered.) |  |
| A2 | 4 | A-1 | <15 m | >15 – ≤30 rooms | Ext, HR, Spr* | – / 5,000 | – / 450 | Spr: Only for basement area, if the area is more than 200 sq.mts. |  |
| A3 | 5 | A-1 | <15 m | >30 rooms | Ext, HR, Spr*, MCP | – / 10,000 | – / 450 | Spr: Only for basement area, if the area is more than 200 sq.mts. |  |
| A4 | 6 | A-3/A-4 | <15 m | any | Ext, HR, Spr* | – / 5,000 | – / 450 | Spr: Only for basement area, if the area is more than 200 sq.mts. |  |
| A5 | 7 | A-3/A-4 | ≥15 – ≤35 m | any | Ext, HR, DC, Spr*, MCP | – / 25,000 | – / 900 | Spr: Only for basement area, if the area is more than 200 sq.mts. |  |
| A6 | 8 | A-3/A-4 | ≥35 – ≤45 m | any | Ext, HR, WR, Spr*, MCP | 75,000 / 5,000 | 1,620 / – | Spr: Only for basement area, if the area is more than 200 square meters area. |  |
| A7 | 9 | A-3/A-4 | ≥45 – ≤60 m | any | Ext, HR, WR, YH, Spr, MCP | 75,000 / 10,000 | 2,280 / – |  |  |
| A8 | 10 | A-3/A-4 | >60 m | any | Ext*, HR, WR, YH, Spr, MCP, Det | 1,00,000 / 25,000 | 2,280 / – | Ext: Minimum 2 per 600 square meters area per floor. |  |
| A11 | 12 | A-5 | <15 m | any | Ext, HR, Spr*, MCP | – / 5,000 | – / 450 | Spr: Only for basement area if the areas is more than 200 m2 | ⚠ Band depends on the covered area on each floor (not exceeding 300 m2 on each floor), which the survey does not record. |
| A12 | 13 | A-5 | <15 m | any | Ext, HR, WR*, Spr*, MCP, Det | 50,000 / 10,000 | 1,620 / – | WR: Required to be provided for buildings with more than two stories<br>Spr: Only for basement area if the areas is more than 200 Sq.mts.<br>Terrace tank: 10,000 liters if the basement is sprinklerd (to be connected with Riser system) | ⚠ Band depends on the covered area in each floor (300 to 1000 m2 in each floor), which the survey does not record; wet riser also depends on number of storeys. |
| A13 | 15 | A-5 | <15 m | any | Ext, HR, WR*, YH, Spr, MCP, Det | 1,00,000 / 10,000 | 1,620 / – | WR: Required to be provided for buildings with more one storey<br>Terrace tank: 10,000 liters if the basement is sprinklered. | ⚠ Band depends on the covered area of a floor (exceeding 1000 m2; the p.12-15 series is per floor), which the survey does not record; wet riser also depends on number of storeys. |
| A9 | 17 | A-5 | ≥15 – ≤30 m | any | Ext, HR, WR, YH, Spr, MCP, Det | 1,50,000 / 20,000 | 2,280 / – |  |  |
| A10 | 19 | A-5/A-6 | >30 m | any | Ext, HR, WR, YH, Spr, MCP, Det | 2,00,000 / 20,000 | 2,280 / – |  |  |
| B1 | 21 | B-1/B-2 | <15 m | any | Ext, Spr* | – / 5,000 | – / 450 | Spr: Only for basement area if the area is more than 200 Sq.m<br>Terrace tank: 5000 Liters if the basement is sprinklered.<br>Terrace pump: 450 LPM capacity if the basement is sprinklered. | ⚠ Band is limited to Ground + One Storey; the survey does not record number of storeys (B2 covers the same height band for Ground + Two or more stories). |
| B2 | 22 | B-1/B-2 | <15 m | any | Ext, HR, Spr* | – / 10,000 | – / 450 | Spr: Only for basement area if the area is more than 200 m2 | ⚠ Band is limited to Ground + Two or more stories; the survey does not record number of storeys (B1 covers the same height band for Ground + One Storey). |
| B3 | 23 | B-1/B-2 | ≥15 – ≤30 m | any | Ext, HR, DC, Spr*, MCP | – / 25,000 | – / 900 | Spr: Only for basement area if the area is more than 200 sq.mt. |  |
| C1 | 25 | C-1 | <15 m | any | Ext*, HR, Spr*, MCP | – / 2,500 | – / – | Ext: Minimum 2 per floor, depending upon the area and travel distance.<br>Spr: Provided in the basement if the area is 200 m2 and above. | ⚠ Band depends on plot area (up to 1000 sq.m), number of storeys (up to ground + 1) and having no beds, none of which the survey records. |
| C2 | 27 | C-1 | <15 m | any | Ext*, HR, DC, Spr*, MCP | – / 5,000 | – / 450 | Ext: Minimum 2 per floor, depending upon the area and travel distance.<br>Spr: Provided in the basement if the area exceeds 200 m2. | ⚠ Band depends on plot area (up to 1000 sq.m), number of storeys (up to ground + 1) and having beds, none of which the survey records. |
| C3 | 27 | C-1 | <15 m | any | Ext*, HR, DC, Spr*, MCP, Det | – / 5,000 | – / 450 | Ext: Minimum 2 per floor, depending upon the area and travel distance.<br>Spr: Provided in the basement if the area exceeds 200 m2. | ⚠ Band depends on plot area (up to 1000 sq.m), number of storeys (ground plus two or more) and having no beds, none of which the survey records. |
| C4 | 27 | C-1 | <15 m | any | Ext*, HR, WR, Spr*, MCP, Det | 50,000 / – | 1,620 / – | Ext: Minimum 2 per floor, depending upon the area and travel distance.<br>Spr: Provided in the basement if the area exceeds 200 m2. | ⚠ Band depends on plot area (up to 1000 sq.m), number of storeys (ground plus two or more) and having beds, none of which the survey records. |
| C5 | 29 | C-1 | <15 m | any | Ext*, HR, WR, YH, Spr*, MCP, Det | 1,00,000 / 10,000 | 1,620 / – | Ext: Minimum 2 per floor, depending upon the area and travel distance.<br>Spr: Only basement is provided if it is more than 200 m2 | ⚠ Band depends on plot area (more than 1000 m2), which the survey does not record. |
| C6 | 31 | C-1 | >15 – ≤24 m | any | Ext*, HR, WR, YH, Spr*, MCP, Det | 1,00,000 / 20,000 | 2,280 / – | Ext: Minimum 2 per floor, depending upon the area and travel distance.<br>Spr: To be provided in suitable places In consultation with Fire and Rescue Services Department |  |
| C7 | 33 | C-1 | >24 – ≤30 m | any | Ext*, HR, WR, YH, Spr*, MCP, Det | 1,50,000 / 20,000 | 2,280 / – | Ext: Minimum 2 per floor, depending upon the area and travel distance.<br>Spr: To be provided in suitable places in consultation with Fire and Rescue Services Department |  |
| C8 | 35 | C-2/C-3 | >15 – ≤24 m | any | Ext*, HR, WR, YH, Spr*, MCP, Det | 75,000 / 10,000 | 2,280 / – | Ext: Minimum 2 per floor, depending upon the area and travel distance.<br>Spr: To be provided in suitable places in consultation with Fire and Rescue Services Department. |  |
| C9 | 38 | C-2/C-3 | ≥24 – ≤30 m | any | Ext*, HR, WR, YH, Spr*, MCP, Det | 1,00,000 / 20,000 | 2,850 / – | Ext: Minimum 2 per floor, depending upon the area and travel distance.<br>Spr: To be provided in suitable places in consultation with Fire and Rescue Services Department. |  |
| D1 | 41 | D-1/D-2/D-3/D-4/D-5 | <10 m | any | Ext, HR, DC, Spr*, MCP | – / 10,000 | – / 450 | Spr: Only for basement area if the area is more than 200 m2 | ⚠ Band depends on the number of persons (up to 300 persons), which the survey does not record. |
| D2 | 43 | D-1/D-2/D-3/D-4/D-5 | <10 m | any | Ext, HR, DC, Spr*, MCP | – / 15,000 | – / 900 | Spr: Only for basement area if the area is more than 200 m2 | ⚠ Band depends on the number of persons (more than 300 persons), which the survey does not record. |
| D3 | 45 | D-1/D-2/D-3/D-4/D-5 | >10 – ≤15 m | any | Ext, HR, WR, Spr*, MCP, Det | 50,000 / 5,000 | 2,280 / – | Spr: Only for basement area if the area is more than 200 m2. |  |
| D4 | 47 | D-1/D-2/D-3/D-4/D-5 | >15 – ≤24 m | any | Ext, HR, WR, YH, Spr, MCP, Det | 75,000 / 10,000 | 2,280 / – |  |  |
| D5 | 49 | D-1/D-2/D-3/D-4/D-5 | >24 – ≤30 m | any | Ext, HR, WR, YH, Spr, MCP, Det | 1,00,000 / 20,000 | 2,280 / – |  |  |
| D6 | 51 | D-6 | ≤30 m | any | Ext, HR, WR, YH, Spr, MCP, Det | 2,00,000 / 20,000 | 2,850 / – |  |  |
| D7 | 53 | D-7 | any | any | Ext, HR, WR, YH, Spr, MCP, Det | 1,00,000 / 20,000 | 2,850 / – |  |  |
| E1 | 55 | E-1/E-2/E-3/E-4/E-5 | <10 m | any | Ext, HR, DC, Spr*, MCP | – / 10,000 | – / 450 | Spr: Only for basement area if the areas is more than 200 m2. |  |
| E2 | 57 | E-1/E-2/E-3/E-4/E-5 | >10 – ≤15 m | any | Ext, HR, WR, YH, Spr*, MCP, Det | 50,000 / 5,000 | 2,280 / 450 | Spr: Only for basement area if the areas is more than 200 m2. |  |
| E3 | 59 | E-1/E-2/E-3/E-4/E-5 | >15 – ≤24 m | any | Ext, HR, WR, YH, Spr, MCP, Det | 75,000 / 10,000 | 2,280 / – |  |  |
| E4 | 61 | E-1/E-2/E-3/E-4/E-5 | >24 – ≤30 m | any | Ext, HR, WR, YH, Spr, MCP, Det | 1,00,000 / 20,000 | 2,280 / – |  |  |
| E5 | 63 | E-1/E-2/E-3/E-4/E-5 | >30 m | any | Ext, HR, WR, YH, Spr, MCP, Det | 2,00,000 / 20,000 | 2,850 / – |  |  |
| F1 | 65 | F-1/F-2 | <15 m | ≤500 m² | Ext, HR, DC, Spr* | – / 5,000 | – / 450 | Spr: Only for basement area if the area is more than 200 m2 | ⚠ Band applies only to a Ground + 1 storey building; the survey does not record the number of storeys. |
| F2 | 67 | F-1/F-2 | <15 m | >500 m² | Ext, HR, DC, Spr*, MCP | – / 25,000 | – / 900 | Spr: Only for basement area if the area is more than 200 m2 | ⚠ Band applies only to a Ground + 1 storey building; the survey does not record the number of storeys (and 'covered area' may not mean total built-up area). |
| F3 | 69 | F-1/F-2 | <15 m | any | Ext, HR, DC, Spr*, MCP | – / 10,000 | – / 900 | Spr: Only for basement area if the area is more than 200 m2 | ⚠ Band applies only to buildings of more than Ground + 1 storey; the survey does not record the number of storeys. |
| F4 | 71 | F-1/F-2 | >15 – ≤24 m | any | Ext, HR, WR, YH, Spr, MCP, Det | 1,00,000 / 10,000 | 2,280 / – |  |  |
| F5 | 73 | F-1/F-2 | >24 – ≤30 m | any | Ext, HR, WR, YH, Spr, MCP, Det | 1,50,000 / 10,000 | 2,280 / – |  |  |
| F6 | 75 | F-3 | any | any | Ext, HR, WR, YH, Spr, MCP, Det | 1,50,000 / 10,000 | 2,280 / – |  |  |
| G1 | 77 | G-1 | ≤18 m | ≤100 m² | Ext*, Spr* | – / 5,000 | – / 450 | Ext: Min 2Nos Per Floor of 100 m2 or 6 Buckets of Water and Sand.<br>Spr: Only for Basement area if the area is more than 200 m2.<br>Terrace tank: 5000 liters if the basement is provided with sprinkler system<br>Terrace pump: 450 LPM if Basement is provided with sprinkler system |  |
| G2 | 78 | G-1 | ≤18 m | >100 – ≤500 m² | Ext, HR, DC, Spr* | – / 5,000 | – / 450 | Spr: Only for Basement area if the area is more than 200 m2. |  |
| G3 | 79 | G-1 | ≤18 m | >500 m² | Ext, HR, WR, DC, YH, Spr, Det | 1,00,000 / 10,000 | 2,280 / – |  |  |
| G4 | 80 | G-2 | ≤18 m | ≤100 m² | Ext*, HR, Spr | – / 10,000 | – / 450 | Ext: Min 2Nos Per Floor of 100 m2 |  |
| G5 | 80 | G-2 | ≤18 m | >100 – ≤500 m² | Ext*, HR, Spr | – / 10,000 | – / 900 | Ext: Min 2Nos Per Floor of 100 m2 |  |
| G6 | 81 | G-2 | ≤18 m | >500 – ≤1000 m² | Ext*, HR, WR*, YH, Spr, MCP, Det | 75,000 / 20,000 | 2,280 / – | Ext: Min 4Nos Per Floor<br>WR: Per 500 m2 Building above 15M in Height. |  |
| G7 | 81 | G-2 | ≤18 m | >1000 m² | Ext*, HR, WR*, YH, Spr, MCP, Det | 1,00,000 / 20,000 | 2,280 / – | Ext: Min 4Nos Per Floor<br>WR: Per 500 m2 Building above 15M in Height. |  |
| G8 | 82 | G-3 | ≤15 m | ≤50 m² | Ext, HR, DC, Spr | – / 5,000 | – / 450 |  |  |
| G9 | 82 | G-3 | ≤15 m | >50 – ≤150 m² | Ext, HR, DC, Spr, Det | – / 5,000 | – / 450 |  |  |
| G10 | 83 | G-3 | ≤15 m | >150 – ≤300 m² | Ext*, HR, WR, Spr, Det | 25,000 / 10,000 | 1,620 / 450 | Ext: Min 4Nos Per Floor |  |
| G11 | 83 | G-3 | ≤15 m | >300 – ≤500 m² | Ext*, HR, WR, YH, Spr, Det | 50,000 / 20,000 | 1,620 / 900 | Ext: Min 4Nos Per Floor |  |
| G12 | 85 | G-3 | ≤15 m | >500 m² | Ext*, HR, WR, YH, Spr, MCP, Det | 1,00,000 / 20,000 | 2,280 / 900 | Ext: Min 4Nos Per Floor |  |
| H1 | 87 | H | <15 m | any | Ext, HR, Spr | 25,000 / 5,000 | 1,620 / – |  | ⚠ Band depends on the covered area (less than 250 m2), which the survey does not record; total built-up area is not the same fact. |
| H2 | 88 | H | <15 m | any | Ext, HR, WR, YH, Spr, Det | 50,000 / 10,000 | 2,280 / 450 |  | ⚠ Band depends on covered area (more than 250 m2) and on the building being Ground floor only; the survey records neither. |
| H3 | 88 | H | <15 m | any | Ext, HR, WR, YH, Spr, Det | 75,000 / 10,000 | 2,280 / 450 |  | ⚠ Band depends on covered area (more than 250 m2) and on the building being Ground plus one floor; the survey records neither. |
| H4 | 90 | H | <15 m | any | Ext, HR, WR, YH, Spr, Det | 1,00,000 / 10,000 | 2,280 / 450 |  | ⚠ Band depends on covered area (more than 250 m2) and on the building having more than Ground plus one floor; the survey records neither. |
| J1 | 92 | J | ≤15 m | any | Ext, HR, YH, Spr, MCP, Det | – / – | – / – |  | ⚠ Band depends on the building being single storey, which the survey does not record. |
| J2 | 93 | J | ≤15 m | any | Ext*, HR, WR, DC, YH, Spr, MCP, Det | – / 50,000 | – / 900 | Ext: Min 2Nos Per Floor / Depends upon the floor area and Hazard | ⚠ Band depends on the building having more than one floor, which the survey does not record. |

## 4. Checker corrections (already applied)

- **C4** p.27, figurePrinted.pumpUgLpm: now "One electric and one diesel pump of each capacity 1620 LPM and an electric pump of capacity 180 LPM at ground level tank"
- **C4** p.27, readingNotes: now "added: figurePrinted.pumpUgLpm cut at the 120-char limit; the printed text continues 'for category (iv) only'."
- **D1** p.41, readingNotes: now "p.41 vs p.43: this row and the p.43 row have the same height band and the same sub-divisions; only the person count (up to 300 / more than 300) separates them."
- **D5** p.49, readingNotes: now "p.49 vs p.51: p.49 gives 2280 LPM pumps for D-1 to D-5; p.51 gives 2850 LPM but says 'for D 6', and p.53 gives 2850 LPM for D-7, so these are different sub-divi"
- **J1** p.92, occupancy: now "Storage, Handling, Manufacture or Processing of highly combustible or explosive materials or products which are liable to burn with extreme rapidity. (...)"
- **J2** p.93, occupancy: now "Storage, Handling, Manufacture or Processing of highly combustible or explosive materials or products which are liable to burn with extreme rapidity. (...)"
- **H2** p.88, figurePrinted.pumpUgLpm: now "One electric and a diesel pump of each capacity 2280 LPM and a electric pump of capacity 180 LPM jockey pump."
- **H3** p.88, figurePrinted.pumpUgLpm: now "One electric and a diesel pump of each capacity 2280 LPM and a electric pump of capacity 180 LPM jockey pump."
- **H4** p.90, figurePrinted.pumpUgLpm: now "One electric and a diesel pump of each capacity 2280 LPM and a electric pump of capacity 180 LPM jockey pump."

## 5. Reading notes (oddities in the PDF)

- **A1** p.3: a terrace tank is required if the basement is sprinklered, but no fire pump is listed on the page.
- **A2** p.4: band is numbered "i )" although it is the second A1 band (p.3 is also "i )", p.5 is "iii )").
- **A2** p.4: the fire pump location is not printed; entered as terrace pump because the only tank on the page is the terrace tank.
- **A5** p.7/p.8: 35 m is inside both bands (p.7 "not exceeding 35 Meters", p.8 "35 Meters and above").
- **A6** DRAFT DIFFERS: draft band says "above 35 m"; p.8 prints "35 Meters and above but not exceeding 45 Meters", so 35 m is included (minInclusive true).
- **A6** p.7/p.8: 35 m is inside both bands; p.8/p.9: 45 m is inside both bands.
- **A6** p.8: item numbers 5 repeat (Fire Service Inlet and MCP both numbered 5).
- **A7** DRAFT DIFFERS: draft band says "above 45 m"; p.9 prints "45 meters and above but not exceeding 60 meters", so 45 m is included (minInclusive true).
- **A7** p.8/p.9: 45 m is inside both bands.
- **A11** Not in the colleague's draft (left out pending a per-floor area fact); drafted here from p.12.
- **A12** Not in the colleague's draft; drafted here from p.13-14.
- **A12** p.13: heading typo "not exceeding 300 m2 but not more than 1000 Sq.mtr." - read as more than 300 and up to 1000 m2 in each floor, between p.12 (up to 300) and p.15 (exceeding 1000).
- **A12** p.13: item 6 is "Automatic detection and extinguishing system Provided at each floor"; entered as autoDetection R.
- **A12** p.13: no jockey pump is listed, unlike other pages with ground-level pumps.
- **A13** Not in the colleague's draft; drafted here from p.15-16.
- **A13** p.15: heading says only "Covered area exceeding 1000 Square meter" without "each floor"; read as per floor from the p.12/p.13 series.
- **A13** p.15: wet riser text "for buildings with more one storey" has a word missing (more than one storey?); copied as printed.
- **A9** p.17: item numbering out of order (6 Fire Service Inlet printed before 5 Automatic Sprinkler System); no effect on values.
- **A10** p.19: A6 Hotels (Starred) appears only on this page; the document has no A6 band at or below 30 m.
- **A10** p.19: heading typo "Sub ivision A6"; item number 6 repeats (Fire Service Inlet and MCP).
- **B1** p.21: terrace tank and terrace pump are required only if the basement is sprinklered; no tank or pump is listed otherwise.
- **B2** p.22: Sl.No 6 is used twice (Fire Service Inlet and Staircase).
- **B3** p.23-24: no Group B page exists for buildings above 30 m in pages 21-40; such buildings match no TNFRS B row.
- **B3** p.23: no wet riser, yard hydrant, detection or underground tank listed for 15-30 m educational buildings; copied as printed.
- **C1** p.25: a terrace tank is listed but no fire pump is listed.
- **C1** p.25: sprinkler threshold is '200 m2 and above' here but 'exceeds 200 m2' on p.27 and 'more than 200 m2' on p.29 (inclusive vs exclusive).
- **C2** p.27: one page covers categories ii, iii and iv with per-category items; split into rows C2, C3, C4.
- **C2** p.27: Sl.No sequence repeats (1,2,3,4,3,4,5...).
- **C2** p.27: wet riser line reads '(a) Not required for categories (i), ( ii) and (iii). (b) To be provided covering all the floors' - read as required for category (iv) only.
- **C3** p.27: terrace tank applies to 'categories (ii),(iii) and (iii)' - (iii) printed twice; likely typo.
- **C4** p.27: terrace tank is printed for 'categories (ii),(iii) and (iii)'; the repeated (iii) may be a typo for (iv). Left terraceTankL null for category iv; confirm with TNFRS.
- **C4** p.27: down comer explicitly 'not required for category (iv)'; wet riser read as required for (iv) only.
- **C4** p.27: figurePrinted.pumpUgLpm cut at the 120-char limit; the printed text continues 'for category (iv) only'.
- **C5** p.29: Sl.No 16 is skipped (15 then 17).
- **C6** p.31: band is 'Above 15' while the lower C1 pages are 'Less than 15'; a building of exactly 15 m matches no C1 row.
- **C7** p.33-34: no C1 page exists above 30 m in pages 21-40; such buildings match no TNFRS C1 row.
- **C8** p.35: no C2/C3 page exists for buildings of 15 m or less in pages 21-40.
- **C8** p.35: underground tank 75,000 L is lower than the 100,000 L given for C1 in the same height band (p.31); copied as printed.
- **C8** p.38 band starts at '24 meter and above' while this band ends at 'not exceeding 24 meters': a 24 m building matches both C8 and C9.
- **C9** p.38: pump capacity printed as 2850 LPM (checked on rendered page), whereas every other page uses 2280 LPM; possible typo, confirm with TNFRS.
- **C9** p.38: band '24 meter and above' overlaps C8 ('not exceeding 24 meters') at exactly 24 m.
- **C9** p.38-40: no C2/C3 page exists above 30 m in pages 21-40.
- **D1** p.41: heading says 'up to 300 persons' but the page lists D1 (fixed seats over 1,000 persons) and D3 (300 or more persons), which cannot be up to 300 persons.
- **D1** p.41: item number 6 is used twice (Fire Service Inlet and Terrace Level over head tank).
- **D1** p.41 vs p.45: 'Less than 10 meter' and 'Above 10 meters' leave a building of exactly 10 m in no band.
- **D1** p.41 vs p.43: this row and the p.43 row have the same height band and the same sub-divisions; only the person count (up to 300 / more than 300) separates them.
- **D2** p.43: heading says 'more than 300 persons' but the page lists D4 (less than 300 persons).
- **D2** p.43: item number 6 is used twice (Fire Service Inlet and Terrace Level over head tank).
- **D2** p.43: heading gives 'more than 300 persons' and p.41 'up to 300 persons'; D3 on both pages is defined as '300 or more persons', so exactly 300 persons is ambiguous.
- **D3** p.45: item number 7 is used twice (Fire Service Inlet and Underground water tank).
- **D5** p.49: heading typo '30meter' (missing space).
- **D5** pp.41-54: no Group D page covers D-1 to D-5 buildings above 30 m.
- **D5** p.49 vs p.51: p.49 gives 2280 LPM pumps for D-1 to D-5; p.51 gives 2850 LPM but says 'for D 6', and p.53 gives 2850 LPM for D-7, so these are different sub-divisions, not a contradiction. The p.51 tank line (100,000 Liters for D 1 to D 5) agrees with p.49.
- **D6** p.51: page heading names only D-6, but the Underground water tank line also gives 100,000 Liters for D 1 to D 5; ugTankL uses the D-6 value 200,000 L.
- **D6** p.51: the heading has no lower height bound, so this row applies to any D-6 building up to 30 m; no page covers D-6 above 30 m.
- **D7** p.53: page has no height band; row applies to all D-7 heights.
- **D7** p.53: item 9 'Manual panel gas flooding - To be provided' has no matching app system column and is not captured.
- **D7** p.54: closing 'Note: All underground shopping area should be fully air-conditioned.' refers to underground shopping (F-3), not D-7; looks carried over from another page.
- **E1** p. 55 'Less than 10 meter' and p. 57 'Above 10 meter' leave a building of exactly 10 m in no Group E band.
- **E1** p. 55 Hose Reel and Down comer: 'Provided at all floors (Per 1000 m2).'
- **E2** p. 57 terrace tank 5000 L is smaller than the 10,000 L required for the lower (<10 m) band on p. 55; printed as is (verified on page image).
- **E4** p. 61 Hose Reel and Wet riser printed as 'Per 1000 Sq.mts.' (no 'Provided at all floors').
- **E5** p. 63 main pump capacity printed 2850 LPM (verified on page image); every other band in this range uses 2280 LPM. Confirm with client whether 2850 is intended.
- **F1** p. 65 'total covered area not exceeding 500 sq.mts' was mapped to total built-up area <= 500 m2; confirm this reading.
- **F1** p. 65 page lists both F-1 (upto 500 m2) and F-2 (more than 500 m2) although the band caps total covered area at 500 sq.mts; F-2 cannot fall in this band if area means the same thing.
- **F1** p. 65 MCP printed 'Not required'.
- **F1** Group F: 'Less than 15 meter' (p. 65/67/69) and 'Above 15 meter' (p. 71) leave a building of exactly 15 m in no Group F band.
- **F2** p. 67 heading says 'covered area exceeding 500 sq.mts' (no 'total'); mapped to total built-up area > 500 m2; confirm.
- **F2** p. 67 item number 4 is used twice (Fire Service Inlet and MCP).
- **F2** p. 67 terrace tank 25,000 L is larger than the 10,000 L for the taller 'more than Ground + 1 storey' band on p. 69; printed as is.
- **F2** p. 67 lists both F-1 (upto 500 m2) and F-2 although the band requires covered area exceeding 500 sq.mts.
- **F3** F1, F2 and F3 all cover height < 15 m and differ only by storeys/covered area, so without a storey count all three overlap for a survey under 15 m.
- **F4** p. 71 Hose Reel printed 'Provided bat all floors (Per 1000 m2).' (typo 'bat').
- **F5** Pages 55-76 have no Group F (F-1/F-2) band above 30 m.
- **F6** p. 75 F-3 page has no height or area band; heading is only 'Group F: Mercantile Buildings'.
- **F6** p. 75 printed 'incidental to the sale or merchandise' (likely 'of').
- **G1** p.77: heading says "Built up area 100Sq.mt (1000sft)" without "up to"; read as up to 100 m2 because p.78 starts at "more than 100 m2".
- **G1** p.77: fire pump location is not printed; entered as terrace pump because the only tank on the page is the terrace tank.
- **G2** p.78: down comer is listed twice (item 2 "Hose Reel Assembly, Down comer System Per 1000 m2" and item 3 "To be provided covering all blocks.").
- **G3** p.79: automatic detection is "At each Floor in consultation with Fire Department"; entered as R. No MCP is listed.
- **G4** p.80: one page covers two bands ("Built up Area 100Sqm (1000sft)" and "Built up area 100sqm to 500 sqm"); split into G4/G5 on the pump figure only; 100 m2 is in both headings, assigned to G4.
- **G4** p.80: fire pump location is not printed; entered as terrace pump because the only tank on the page is the terrace tank.
- **G5** p.80: same page as G4; heading "100sqm to 500 sqm" overlaps G4 at 100 m2 and p.81 ("500 m2 and up to 1000 m2") at 500 m2.
- **G5** p.80: fire pump location is not printed; entered as terrace pump because the only tank on the page is the terrace tank.
- **G6** p.81: heading "Built up Area 500 m2 and up to 1000 m2" includes 500 m2, which p.80 also covers; minAreaSqm 500 entered as exclusive.
- **G6** p.81: one page covers bands III and IV; split into G6/G7 on the underground tank figure only.
- **G6** p.81: automatic detection is "At each floors consultation with fire departments."; entered as R.
- **G7** p.81: automatic detection is "At each floors consultation with fire departments."; entered as R.
- **G8** p.82: automatic detection "(a) Not required in case of built up area up to 50 m2"; entered as NR for this band.
- **G8** p.82: sprinklers "Required for the entire building irrespective of built up area", even at 50 m2.
- **G8** p.82: item number 4 repeats (sprinkler and terrace tank).
- **G9** p.82: automatic detection "(b) Required in case of built up area exceeds 50 m2"; entered as R for this band.
- **G10** p.83: yard hydrants "(a) Not required for the built up area up to 300 m2"; entered as NR for this band.
- **G10** p.83: automatic detection is "At each floors consultation with fire departments."; entered as R.
- **G11** p.83: yard hydrants "(b) Provided if the built up area exceeds 300 m2"; entered as R for this band.
- **G11** p.83: automatic detection is "At each floors consultation with fire departments."; entered as R.
- **G12** p.85: automatic detection is "At each floors consultation with fire departments."; entered as R.
- **H1** p. 87: 'fright depots' is printed (likely 'freight').
- **H1** p. 87-90: H bands are 'covered area less than 250 m2' and 'more than 250 m2'; exactly 250 m2 is not covered by either band.
- **H1** p. 87-90: Group H says 'Above 15 meters in height not permitted' but all bands are 'Below 15 meters', so a building of exactly 15 m matches no H row.
- **H1** p. 87: a terrace tank (5000 liters) is listed but no wet riser or terrace pump.
- **H2** p. 88: one page covers 'i) Ground floor only. ii) Ground plus one Floor.' and differs only in the underground tank, so it is split into H2 and H3.
- **H2** p. 88: page title reads 'Requirements of Fire Safety Installations and Life Safety Measures for Various Categories' (other pages say 'Arrangements ... Various Uses of Buildings').
- **H2** p. 88: pump text printed as '(a) Ground level: One electric and a diesel pump ...'; the '(a) Ground level: ' prefix is dropped in figurePrinted to fit 120 chars.
- **H3** p. 88: split from the same page as H2; only the underground tank differs.
- **H3** p. 88: pump text printed as '(a) Ground level: One electric and a diesel pump ...'; the '(a) Ground level: ' prefix is dropped in figurePrinted to fit 120 chars.
- **H4** p. 90: heading numbered 'ii)' in lowercase while p. 88 uses 'II)' for the same band; the storey item is 'iii)', continuing i) and ii) from p. 88.
- **H4** p. 90: pump text printed as '(a) At ground level: One electric and a diesel pump ...'; the '(a) At ground level: ' prefix is dropped in figurePrinted to fit 120 chars.
- **J1** p. 92: underground tank and pump are printed as rules, not numbers ('Minimum 4 hrs fire fighting requirements'; 'Pump capacity shall be based on the covered area of the building'), so ugTankL and pumpUgLpm are null; the printed text is kept in figurePrinted.
- **J1** p. 92: occupancy is 225 chars, cut to its first sentence to fit 160 chars. Full: 'Storage, Handling, Manufacture or Processing of highly combustible or explosive materials or products which are liable to burn with extreme rapidity. Highly toxic, corrosive alkalis, acids or other liquids and etc., refer NBC'.
- **J1** p. 92: max height 15 m taken from 'Above 15 meters in height not Permitted' (15 m itself permitted).
- **J1** p. 92-93: J1 and J2 bands overlap on height (both up to 15 m); they differ only by storeys, which the survey does not record.
- **J2** p. 93: underground tank ('Minimum 4 hrs fire fighting requirements') and ground pump ('based on the covered area of the building') are not numbers, so ugTankL and pumpUgLpm are null.
- **J2** p. 93: 'Wet Riser System cum Down comer System' sets both wetRiser and downComer.
- **J2** p. 93: 'Provide (Per 500 m2)' for hose reel (typo for 'Provided'). Yard hydrant 'All around the Building at 30 Mt. Interval'; MCP 'Provided near the exit doors' (placement, not a condition).
- **J2** p. 94: 'Dependents upon the type of construction...' printed under Means of Escape (life safety, ignored).
- **J2** p. 93: occupancy cut to its first sentence to fit 160 chars; full text as on p. 92.
