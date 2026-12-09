/**
 * TNFRS "Requirements of Fire Safety Installations" (2009), Groups A to J: 61 rows as drafted and checked
 * against the client PDF. GENERATED from build-docs/features/tnfrs-rows.json; edit that file and regenerate.
 * Review: build-docs/features/tnfrs-rules-review.md. needsFact = the row needs a fact the survey does not record yet.
 */
import type { Requirements } from "@/lib/nbc";

export type TnfrsRowData = {
  key: string; page: number; needsFact: string | null;
  groupCode: string; subdivision: string; occupancy: string; condition: string;
  minHeightM: number | null; minInclusive: boolean; maxHeightM: number | null; maxInclusive: boolean;
  minRooms: number | null; maxRooms: number | null; minAreaSqm: number | null; maxAreaSqm: number | null;
  requirements: Requirements; readingNotes: string[];
};

export const TNFRS_ROW_DATA: TnfrsRowData[] = [
 {
  "key": "A1",
  "page": 3,
  "needsFact": null,
  "groupCode": "A",
  "subdivision": "A-1",
  "occupancy": "Lodging or Rooming houses",
  "condition": "Group A: Residential - (Less than 15 Mts in Height) Sub Division A1 - Lodging or Rooming houses i ) Up to 15 rooms",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": 15,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "NR",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "terraceTankL": "5,000 liters capacity (if basement is sprinklered.)"
   },
   "conds": {
    "sprinkler": "Not required. (Note: To be provided if the basement area exceeds 200 m2)",
    "terraceTankL": "5,000 liters capacity (if basement is sprinklered.)"
   }
  },
  "readingNotes": [
   "p.3: a terrace tank is required if the basement is sprinklered, but no fire pump is listed on the page."
  ]
 },
 {
  "key": "A2",
  "page": 4,
  "needsFact": null,
  "groupCode": "A",
  "subdivision": "A-1",
  "occupancy": "Lodging or Rooming houses",
  "condition": "Group A :Residential - (Less than 15 Mts in Height) Sub Division A1 - Lodging or Rooming houses i ) More than 15 rooms and up to 30 rooms",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": 15,
  "maxRooms": 30,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "5000 liters (+ 5000 liters if the basement is sprinklered)",
    "pumpTerraceLpm": "(a). 450 LPM (or) (b).900 LPM if the basement is sprinklered"
   },
   "conds": {
    "sprinkler": "Only for basement area, if the area is more than 200 sq.mts."
   }
  },
  "readingNotes": [
   "p.4: band is numbered \"i )\" although it is the second A1 band (p.3 is also \"i )\", p.5 is \"iii )\").",
   "p.4: the fire pump location is not printed; entered as terrace pump because the only tank on the page is the terrace tank."
  ]
 },
 {
  "key": "A3",
  "page": 5,
  "needsFact": null,
  "groupCode": "A",
  "subdivision": "A-1",
  "occupancy": "Lodging or Rooming houses",
  "condition": "Group A: Residential - (Less than 15 Meters in Height) Sub Division A1 - Lodging or Rooming houses - iii ) More than 30 rooms",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": 30,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 10000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "(a).10,000 liters (or) (b). 15000 liters if the basement is sprinklered",
    "pumpTerraceLpm": "(a).450 LPM at terrace level (or) (b).900 LPM if the basement is sprinklered."
   },
   "conds": {
    "sprinkler": "Only for basement area, if the area is more than 200 sq.mts."
   }
  },
  "readingNotes": []
 },
 {
  "key": "A4",
  "page": 6,
  "needsFact": null,
  "groupCode": "A",
  "subdivision": "A-3/A-4",
  "occupancy": "Dormitories / Apartments Houses",
  "condition": "Group A: Residential - (Less than 15 Meters in Height) Sub Division A3 – Dormitories / A4 - Apartments Houses",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "(a). 5,000 liters (or) (b).10000 liters if the basement is sprinklered.",
    "pumpTerraceLpm": "(a). 450 LPM at terrace level. (or) (b). 900 LPM if the basement area is sprinklered"
   },
   "conds": {
    "sprinkler": "Only for basement area, if the area is more than 200 sq.mts."
   }
  },
  "readingNotes": []
 },
 {
  "key": "A5",
  "page": 7,
  "needsFact": null,
  "groupCode": "A",
  "subdivision": "A-3/A-4",
  "occupancy": "Dormitories / Apartments Houses",
  "condition": "Group A: Residential - (15 Meters and above but not exceeding 35 Meters) Sub Division A3 - Dormitories Sub Division A4 - Apartments Houses",
  "minHeightM": 15,
  "minInclusive": true,
  "maxHeightM": 35,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 25000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 900,
   "notes": {},
   "printed": {
    "pumpTerraceLpm": "900 LPM at terrace level tank."
   },
   "conds": {
    "sprinkler": "Only for basement area, if the area is more than 200 sq.mts."
   }
  },
  "readingNotes": [
   "p.7/p.8: 35 m is inside both bands (p.7 \"not exceeding 35 Meters\", p.8 \"35 Meters and above\")."
  ]
 },
 {
  "key": "A6",
  "page": 8,
  "needsFact": null,
  "groupCode": "A",
  "subdivision": "A-3/A-4",
  "occupancy": "Dormitories / Apartments Houses",
  "condition": "Group A: Residential - (35 Meters and above but not exceeding 45 Meters) Sub Division A3 – Dormitories / Sub Division A4 - Apartments Houses",
  "minHeightM": 35,
  "minInclusive": true,
  "maxHeightM": 45,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": 75000,
   "terraceTankL": 5000,
   "pumpUgLpm": 1620,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "terraceTankL": "5,000 liters (+ 5000 liters if the basement is sprinklered)",
    "pumpUgLpm": "1 electric and 1 diesel pump of each capacity 1620 LPM and 1 electric pump 180 LPM (Jockey Pump) at ground level."
   },
   "conds": {
    "sprinkler": "Only for basement area, if the area is more than 200 square meters area."
   }
  },
  "readingNotes": [
   "DRAFT DIFFERS: draft band says \"above 35 m\"; p.8 prints \"35 Meters and above but not exceeding 45 Meters\", so 35 m is included (minInclusive true).",
   "p.7/p.8: 35 m is inside both bands; p.8/p.9: 45 m is inside both bands.",
   "p.8: item numbers 5 repeat (Fire Service Inlet and MCP both numbered 5)."
  ]
 },
 {
  "key": "A7",
  "page": 9,
  "needsFact": null,
  "groupCode": "A",
  "subdivision": "A-3/A-4",
  "occupancy": "Dormitories / Apartment Houses",
  "condition": "Group A: Residential - (45 meters and above but not exceeding 60 meters) Sub Division A3 – Dormitories / Sub Division A4 - Apartment Houses",
  "minHeightM": 45,
  "minInclusive": true,
  "maxHeightM": 60,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": 75000,
   "terraceTankL": 10000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "pumpUgLpm": "1 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)"
   }
  },
  "readingNotes": [
   "DRAFT DIFFERS: draft band says \"above 45 m\"; p.9 prints \"45 meters and above but not exceeding 60 meters\", so 45 m is included (minInclusive true).",
   "p.8/p.9: 45 m is inside both bands."
  ]
 },
 {
  "key": "A8",
  "page": 10,
  "needsFact": null,
  "groupCode": "A",
  "subdivision": "A-3/A-4",
  "occupancy": "Dormitories / Apartment Houses",
  "condition": "Group A: Residential - (Above 60 meters) Sub Division A3 – Dormitories / Sub Division A4 - Apartment Houses",
  "minHeightM": 60,
  "minInclusive": false,
  "maxHeightM": null,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 25000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)"
   },
   "conds": {
    "extinguisher": "Minimum 2 per 600 square meters area per floor."
   }
  },
  "readingNotes": []
 },
 {
  "key": "A11",
  "page": 12,
  "needsFact": "Band depends on the covered area on each floor (not exceeding 300 m2 on each floor), which the survey does not record.",
  "groupCode": "A",
  "subdivision": "A-5",
  "occupancy": "Hotels",
  "condition": "Group A: Residential - Hotels (Less than 15 Meters) Sub Division A5 - Hotels i) Covered area not exceeding 300 m2 on each floor",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "pumpTerraceLpm": "450 LPM at terrace level"
   },
   "conds": {
    "sprinkler": "Only for basement area if the areas is more than 200 m2"
   }
  },
  "readingNotes": [
   "Not in the colleague's draft (left out pending a per-floor area fact); drafted here from p.12."
  ]
 },
 {
  "key": "A12",
  "page": 13,
  "needsFact": "Band depends on the covered area in each floor (300 to 1000 m2 in each floor), which the survey does not record; wet riser also depends on number of storeys.",
  "groupCode": "A",
  "subdivision": "A-5",
  "occupancy": "Hotels",
  "condition": "Group A: Residential - Hotels (Less than 15 Mts) Sub Division A5 - Hotels ii) Covered area not exceeding 300 m2 but not more than 1000 Sq.mtr. in each floor",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 50000,
   "terraceTankL": 10000,
   "pumpUgLpm": 1620,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "terraceTankL": "10,000 liters if the basement is sprinklerd (to be connected with Riser system)",
    "pumpUgLpm": "1 electric and 1 diesel pump of 1620 LPM at ground level"
   },
   "conds": {
    "wetRiser": "Required to be provided for buildings with more than two stories",
    "sprinkler": "Only for basement area if the areas is more than 200 Sq.mts.",
    "terraceTankL": "10,000 liters if the basement is sprinklerd (to be connected with Riser system)"
   }
  },
  "readingNotes": [
   "Not in the colleague's draft; drafted here from p.13-14.",
   "p.13: heading typo \"not exceeding 300 m2 but not more than 1000 Sq.mtr.\" - read as more than 300 and up to 1000 m2 in each floor, between p.12 (up to 300) and p.15 (exceeding 1000).",
   "p.13: item 6 is \"Automatic detection and extinguishing system Provided at each floor\"; entered as autoDetection R.",
   "p.13: no jockey pump is listed, unlike other pages with ground-level pumps."
  ]
 },
 {
  "key": "A13",
  "page": 15,
  "needsFact": "Band depends on the covered area of a floor (exceeding 1000 m2; the p.12-15 series is per floor), which the survey does not record; wet riser also depends on number of storeys.",
  "groupCode": "A",
  "subdivision": "A-5",
  "occupancy": "Hotels",
  "condition": "Group A: Residential - Hotels (Less than 15 meters) Sub Division A5 - Hotels iii) Covered area exceeding 1000 Square meter",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 10000,
   "pumpUgLpm": 1620,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "terraceTankL": "10,000 liters if the basement is sprinklered.",
    "pumpUgLpm": "One electric and one diesel pump of each capacity 1620 LPM and one electric pump of capacity 180 LPM"
   },
   "conds": {
    "wetRiser": "Required to be provided for buildings with more one storey",
    "terraceTankL": "10,000 liters if the basement is sprinklered."
   }
  },
  "readingNotes": [
   "Not in the colleague's draft; drafted here from p.15-16.",
   "p.15: heading says only \"Covered area exceeding 1000 Square meter\" without \"each floor\"; read as per floor from the p.12/p.13 series.",
   "p.15: wet riser text \"for buildings with more one storey\" has a word missing (more than one storey?); copied as printed."
  ]
 },
 {
  "key": "A9",
  "page": 17,
  "needsFact": null,
  "groupCode": "A",
  "subdivision": "A-5",
  "occupancy": "Hotels",
  "condition": "Group A: Residential - (15 meter and above but not exceeding 30 meter) Sub Division A5 - Hotels",
  "minHeightM": 15,
  "minInclusive": true,
  "maxHeightM": 30,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 150000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "pumpUgLpm": "1 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)"
   }
  },
  "readingNotes": [
   "p.17: item numbering out of order (6 Fire Service Inlet printed before 5 Automatic Sprinkler System); no effect on values."
  ]
 },
 {
  "key": "A10",
  "page": 19,
  "needsFact": null,
  "groupCode": "A",
  "subdivision": "A-5/A-6",
  "occupancy": "Hotels / Hotels (Starred)",
  "condition": "Group A : Residential - (Above 30 meters ) Sub Division A5- Hotels . Sub ivision A6 - Hotels (Starred)",
  "minHeightM": 30,
  "minInclusive": false,
  "maxHeightM": null,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 200000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)"
   }
  },
  "readingNotes": [
   "p.19: A6 Hotels (Starred) appears only on this page; the document has no A6 band at or below 30 m.",
   "p.19: heading typo \"Sub ivision A6\"; item number 6 repeats (Fire Service Inlet and MCP)."
  ]
 },
 {
  "key": "B1",
  "page": 21,
  "needsFact": "Band is limited to Ground + One Storey; the survey does not record number of storeys (B2 covers the same height band for Ground + Two or more stories).",
  "groupCode": "B",
  "subdivision": "B-1/B-2",
  "occupancy": "Educational Buildings: B1 Schools up to Senior Secondary Level; B2 All others/training Institutions",
  "condition": "Group B: Educational Buildings (Less than 15 meters in Height, Ground + One Storey)",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "NR",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "5000 Liters if the basement is sprinklered.",
    "pumpTerraceLpm": "450 LPM capacity if the basement is sprinklered."
   },
   "conds": {
    "sprinkler": "Only for basement area if the area is more than 200 Sq.m",
    "terraceTankL": "5000 Liters if the basement is sprinklered.",
    "pumpTerraceLpm": "450 LPM capacity if the basement is sprinklered."
   }
  },
  "readingNotes": [
   "p.21: terrace tank and terrace pump are required only if the basement is sprinklered; no tank or pump is listed otherwise."
  ]
 },
 {
  "key": "B2",
  "page": 22,
  "needsFact": "Band is limited to Ground + Two or more stories; the survey does not record number of storeys (B1 covers the same height band for Ground + One Storey).",
  "groupCode": "B",
  "subdivision": "B-1/B-2",
  "occupancy": "Educational Buildings: B1 Schools up to Senior Secondary Level; B2 All others/training Institutions",
  "condition": "Group B: Educational Buildings (Less than 15 meters in Height, Ground + Two or more stories)",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 10000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "10000 Liters (+5000 liters if the basement is provided with sprinkler system)",
    "pumpTerraceLpm": "An electric pump of capacity 450 LPM (+ 450 LPM if the basement is sprinklered)"
   },
   "conds": {
    "sprinkler": "Only for basement area if the area is more than 200 m2"
   }
  },
  "readingNotes": [
   "p.22: Sl.No 6 is used twice (Fire Service Inlet and Staircase)."
  ]
 },
 {
  "key": "B3",
  "page": 23,
  "needsFact": null,
  "groupCode": "B",
  "subdivision": "B-1/B-2",
  "occupancy": "Educational Buildings: B1 Schools up to Senior Secondary Level; B2 All others/Training Institutions",
  "condition": "Group B: Educational Buildings (15 meters and above but not exceeding 30 meters in Height)",
  "minHeightM": 15,
  "minInclusive": true,
  "maxHeightM": 30,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 25000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 900,
   "notes": {},
   "printed": {
    "terraceTankL": "25000 Liters.",
    "pumpTerraceLpm": "Pump of capacity 900 LPM."
   },
   "conds": {
    "sprinkler": "Only for basement area if the area is more than 200 sq.mt."
   }
  },
  "readingNotes": [
   "p.23-24: no Group B page exists for buildings above 30 m in pages 21-40; such buildings match no TNFRS B row.",
   "p.23: no wet riser, yard hydrant, detection or underground tank listed for 15-30 m educational buildings; copied as printed."
  ]
 },
 {
  "key": "C1",
  "page": 25,
  "needsFact": "Band depends on plot area (up to 1000 sq.m), number of storeys (up to ground + 1) and having no beds, none of which the survey records.",
  "groupCode": "C",
  "subdivision": "C-1",
  "occupancy": "Institutional: C1 Hospitals, Sanatoria and Nursing Homes",
  "condition": "Group C: Institutional - (Less than 15 meters); Less than 15 meters in height with plot area up to 1000 Sq.mt.; i. Up to ground + 1 storey with no beds",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 2500,
   "pumpUgLpm": null,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "terraceTankL": "2,500 liters. (+ 2500 liters if the basement is provided with sprinkler system.)"
   },
   "conds": {
    "extinguisher": "Minimum 2 per floor, depending upon the area and travel distance.",
    "sprinkler": "Provided in the basement if the area is 200 m2 and above."
   }
  },
  "readingNotes": [
   "p.25: a terrace tank is listed but no fire pump is listed.",
   "p.25: sprinkler threshold is '200 m2 and above' here but 'exceeds 200 m2' on p.27 and 'more than 200 m2' on p.29 (inclusive vs exclusive)."
  ]
 },
 {
  "key": "C2",
  "page": 27,
  "needsFact": "Band depends on plot area (up to 1000 sq.m), number of storeys (up to ground + 1) and having beds, none of which the survey records.",
  "groupCode": "C",
  "subdivision": "C-1",
  "occupancy": "Institutional: C1 Hospitals, Sanatoria and Nursing Homes",
  "condition": "Group C: Institutional - (Less than 15 meters); Less than 15 meters in height with plot area up to 1000 Sq.mt.; ii. Up to ground plus one storey with beds",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "5,000 liters.(+ 5000 liters if the basement is provided with sprinkler system) for categories (ii),(iii) and (iii).",
    "pumpTerraceLpm": "450 LPM (+ 450 LPM if the basement is provided with the sprinkler system) at terrace level for (ii) (iii) only"
   },
   "conds": {
    "extinguisher": "Minimum 2 per floor, depending upon the area and travel distance.",
    "sprinkler": "Provided in the basement if the area exceeds 200 m2."
   }
  },
  "readingNotes": [
   "p.27: one page covers categories ii, iii and iv with per-category items; split into rows C2, C3, C4.",
   "p.27: Sl.No sequence repeats (1,2,3,4,3,4,5...).",
   "p.27: wet riser line reads '(a) Not required for categories (i), ( ii) and (iii). (b) To be provided covering all the floors' - read as required for category (iv) only."
  ]
 },
 {
  "key": "C3",
  "page": 27,
  "needsFact": "Band depends on plot area (up to 1000 sq.m), number of storeys (ground plus two or more) and having no beds, none of which the survey records.",
  "groupCode": "C",
  "subdivision": "C-1",
  "occupancy": "Institutional: C1 Hospitals, Sanatoria and Nursing Homes",
  "condition": "Group C: Institutional - (Less than 15 meters); Less than 15 meters in height with plot area up to 1000 Sq.mt.; iii. Ground plus two or more stories, with no beds",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "5,000 liters.(+ 5000 liters if the basement is provided with sprinkler system) for categories (ii),(iii) and (iii).",
    "pumpTerraceLpm": "450 LPM (+ 450 LPM if the basement is provided with the sprinkler system) at terrace level for (ii) (iii) only"
   },
   "conds": {
    "extinguisher": "Minimum 2 per floor, depending upon the area and travel distance.",
    "sprinkler": "Provided in the basement if the area exceeds 200 m2."
   }
  },
  "readingNotes": [
   "p.27: terrace tank applies to 'categories (ii),(iii) and (iii)' - (iii) printed twice; likely typo."
  ]
 },
 {
  "key": "C4",
  "page": 27,
  "needsFact": "Band depends on plot area (up to 1000 sq.m), number of storeys (ground plus two or more) and having beds, none of which the survey records.",
  "groupCode": "C",
  "subdivision": "C-1",
  "occupancy": "Institutional: C1 Hospitals, Sanatoria and Nursing Homes",
  "condition": "Group C: Institutional - (Less than 15 meters); Less than 15 meters in height with plot area up to 1000 Sq.mt.; iv. Ground plus two or more stories, with beds",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 50000,
   "terraceTankL": null,
   "pumpUgLpm": 1620,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "(b) 50000 liters for category (iv) only",
    "pumpUgLpm": "One electric and one diesel pump of each capacity 1620 LPM and an electric pump of capacity 180 LPM at ground level tank"
   },
   "conds": {
    "extinguisher": "Minimum 2 per floor, depending upon the area and travel distance.",
    "sprinkler": "Provided in the basement if the area exceeds 200 m2."
   }
  },
  "readingNotes": [
   "p.27: terrace tank is printed for 'categories (ii),(iii) and (iii)'; the repeated (iii) may be a typo for (iv). Left terraceTankL null for category iv; confirm with TNFRS.",
   "p.27: down comer explicitly 'not required for category (iv)'; wet riser read as required for (iv) only.",
   "p.27: figurePrinted.pumpUgLpm cut at the 120-char limit; the printed text continues 'for category (iv) only'."
  ]
 },
 {
  "key": "C5",
  "page": 29,
  "needsFact": "Band depends on plot area (more than 1000 m2), which the survey does not record.",
  "groupCode": "C",
  "subdivision": "C-1",
  "occupancy": "Institutional: C1 Hospitals, Sanatoria and Nursing Homes",
  "condition": "Group C: Institutional - (Less than 15 mts); Less than 15 meters in height with plot area more than 1000 m2",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 10000,
   "pumpUgLpm": 1620,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "100,000 liters.",
    "terraceTankL": "10,000 liters",
    "pumpUgLpm": "One electric and one diesel pump of each capacity 1620 LPM and one electric pump of capacity 180 LPM"
   },
   "conds": {
    "extinguisher": "Minimum 2 per floor, depending upon the area and travel distance.",
    "sprinkler": "Only basement is provided if it is more than 200 m2"
   }
  },
  "readingNotes": [
   "p.29: Sl.No 16 is skipped (15 then 17)."
  ]
 },
 {
  "key": "C6",
  "page": 31,
  "needsFact": null,
  "groupCode": "C",
  "subdivision": "C-1",
  "occupancy": "Institutional: C1 Hospitals, Sanatoria and Nursing Homes",
  "condition": "Group C: Institutional - (Above 15meters but not exceeding 24 meters)",
  "minHeightM": 15,
  "minInclusive": false,
  "maxHeightM": 24,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "100,000 liters",
    "terraceTankL": "20,000 liters",
    "pumpUgLpm": "1 electric and 1 diesel pump of capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)"
   },
   "conds": {
    "extinguisher": "Minimum 2 per floor, depending upon the area and travel distance.",
    "sprinkler": "To be provided in suitable places In consultation with Fire and Rescue Services Department"
   }
  },
  "readingNotes": [
   "p.31: band is 'Above 15' while the lower C1 pages are 'Less than 15'; a building of exactly 15 m matches no C1 row."
  ]
 },
 {
  "key": "C7",
  "page": 33,
  "needsFact": null,
  "groupCode": "C",
  "subdivision": "C-1",
  "occupancy": "Institutional: C1 Hospitals, Sanatoria and Nursing Homes",
  "condition": "Group C: Institutional - (Above 24 meters but not exceeding 30 meters)",
  "minHeightM": 24,
  "minInclusive": false,
  "maxHeightM": 30,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 150000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "150,000 liters",
    "terraceTankL": "20,000 liters.",
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)"
   },
   "conds": {
    "extinguisher": "Minimum 2 per floor, depending upon the area and travel distance.",
    "sprinkler": "To be provided in suitable places in consultation with Fire and Rescue Services Department"
   }
  },
  "readingNotes": [
   "p.33-34: no C1 page exists above 30 m in pages 21-40; such buildings match no TNFRS C1 row."
  ]
 },
 {
  "key": "C8",
  "page": 35,
  "needsFact": null,
  "groupCode": "C",
  "subdivision": "C-2/C-3",
  "occupancy": "Institutional: C2 Custodial Institutions; C3 Penal and Mental Institutions",
  "condition": "Group C: Institutional - (Above 15 meters but not exceeding 24 meters)",
  "minHeightM": 15,
  "minInclusive": false,
  "maxHeightM": 24,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 75000,
   "terraceTankL": 10000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "75,000 liters",
    "terraceTankL": "10,000 liters",
    "pumpUgLpm": "1 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)"
   },
   "conds": {
    "extinguisher": "Minimum 2 per floor, depending upon the area and travel distance.",
    "sprinkler": "To be provided in suitable places in consultation with Fire and Rescue Services Department."
   }
  },
  "readingNotes": [
   "p.35: no C2/C3 page exists for buildings of 15 m or less in pages 21-40.",
   "p.35: underground tank 75,000 L is lower than the 100,000 L given for C1 in the same height band (p.31); copied as printed.",
   "p.38 band starts at '24 meter and above' while this band ends at 'not exceeding 24 meters': a 24 m building matches both C8 and C9."
  ]
 },
 {
  "key": "C9",
  "page": 38,
  "needsFact": null,
  "groupCode": "C",
  "subdivision": "C-2/C-3",
  "occupancy": "Institutional: C2 Custodial Institutions; C3 Penal and Mental Institutions",
  "condition": "Group C: Institutional - (24 meter and above but not exceeding 30 meter)",
  "minHeightM": 24,
  "minInclusive": true,
  "maxHeightM": 30,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2850,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "100,000 liters",
    "terraceTankL": "20,000 liters",
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2850 LPM and 1 electric pump 180 LPM (Jockey Pump)"
   },
   "conds": {
    "extinguisher": "Minimum 2 per floor, depending upon the area and travel distance.",
    "sprinkler": "To be provided in suitable places in consultation with Fire and Rescue Services Department."
   }
  },
  "readingNotes": [
   "p.38: pump capacity printed as 2850 LPM (checked on rendered page), whereas every other page uses 2280 LPM; possible typo, confirm with TNFRS.",
   "p.38: band '24 meter and above' overlaps C8 ('not exceeding 24 meters') at exactly 24 m.",
   "p.38-40: no C2/C3 page exists above 30 m in pages 21-40."
  ]
 },
 {
  "key": "D1",
  "page": 41,
  "needsFact": "Band depends on the number of persons (up to 300 persons), which the survey does not record.",
  "groupCode": "D",
  "subdivision": "D-1/D-2/D-3/D-4/D-5",
  "occupancy": "Assembly Buildings (Sub Divisions D1, D2, D3, D4, D5)",
  "condition": "Group D: Assembly Buildings (Less than 10 meter in Height, up to 300 persons)",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 10,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 10000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "10,000 Liters capacity. Add 5,000 Liters capacity if the provision of Sprinkler system in the basement.",
    "pumpTerraceLpm": "Pump of capacity 450 LPM. If the provision of sprinkler system to be provided, then 900 LPM"
   },
   "conds": {
    "sprinkler": "Only for basement area if the area is more than 200 m2"
   }
  },
  "readingNotes": [
   "p.41: heading says 'up to 300 persons' but the page lists D1 (fixed seats over 1,000 persons) and D3 (300 or more persons), which cannot be up to 300 persons.",
   "p.41: item number 6 is used twice (Fire Service Inlet and Terrace Level over head tank).",
   "p.41 vs p.45: 'Less than 10 meter' and 'Above 10 meters' leave a building of exactly 10 m in no band.",
   "p.41 vs p.43: this row and the p.43 row have the same height band and the same sub-divisions; only the person count (up to 300 / more than 300) separates them."
  ]
 },
 {
  "key": "D2",
  "page": 43,
  "needsFact": "Band depends on the number of persons (more than 300 persons), which the survey does not record.",
  "groupCode": "D",
  "subdivision": "D-1/D-2/D-3/D-4/D-5",
  "occupancy": "Assembly Buildings (Sub Divisions D1, D2, D3, D4, D5)",
  "condition": "Group D: Assembly Buildings (Less than 10 meters in Height, more than 300 persons)",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 10,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 15000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 900,
   "notes": {},
   "printed": {
    "terraceTankL": "15,000 Liters. Add 5,000 Liters if the provision of Sprinkler system is provided in the basement",
    "pumpTerraceLpm": "Pump of capacity 900 LPM."
   },
   "conds": {
    "sprinkler": "Only for basement area if the area is more than 200 m2"
   }
  },
  "readingNotes": [
   "p.43: heading says 'more than 300 persons' but the page lists D4 (less than 300 persons).",
   "p.43: item number 6 is used twice (Fire Service Inlet and Terrace Level over head tank).",
   "p.43: heading gives 'more than 300 persons' and p.41 'up to 300 persons'; D3 on both pages is defined as '300 or more persons', so exactly 300 persons is ambiguous."
  ]
 },
 {
  "key": "D3",
  "page": 45,
  "needsFact": null,
  "groupCode": "D",
  "subdivision": "D-1/D-2/D-3/D-4/D-5",
  "occupancy": "Assembly Buildings (Sub Divisions D1, D2, D3, D4, D5)",
  "condition": "Group D: Assembly Buildings (Above 10 meters, but not exceeding 15 meters in Height)",
  "minHeightM": 10,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 50000,
   "terraceTankL": 5000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "50,000 Liters capacity.",
    "terraceTankL": "5,000 Liters capacity. Add 5000 liters if basement is sprinklered.",
    "pumpUgLpm": "1 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)."
   },
   "conds": {
    "sprinkler": "Only for basement area if the area is more than 200 m2."
   }
  },
  "readingNotes": [
   "p.45: item number 7 is used twice (Fire Service Inlet and Underground water tank)."
  ]
 },
 {
  "key": "D4",
  "page": 47,
  "needsFact": null,
  "groupCode": "D",
  "subdivision": "D-1/D-2/D-3/D-4/D-5",
  "occupancy": "Assembly Buildings (Sub Divisions D1, D2, D3, D4, D5)",
  "condition": "Group D: Assembly Buildings (Above 15 meter, but not exceeding 24 meter in Height)",
  "minHeightM": 15,
  "minInclusive": false,
  "maxHeightM": 24,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 75000,
   "terraceTankL": 10000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "75,000 Liters capacity.",
    "terraceTankL": "10,000 Liters capacity.",
    "pumpUgLpm": "1 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)."
   }
  },
  "readingNotes": []
 },
 {
  "key": "D5",
  "page": 49,
  "needsFact": null,
  "groupCode": "D",
  "subdivision": "D-1/D-2/D-3/D-4/D-5",
  "occupancy": "Assembly Buildings (Sub Divisions D1, D2, D3, D4, D5)",
  "condition": "Group D: Assembly Buildings (Above 24 meter, but not exceeding 30meter in Height)",
  "minHeightM": 24,
  "minInclusive": false,
  "maxHeightM": 30,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "100,000 Liters.",
    "terraceTankL": "20,000 Liters.",
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)."
   }
  },
  "readingNotes": [
   "p.49: heading typo '30meter' (missing space).",
   "pp.41-54: no Group D page covers D-1 to D-5 buildings above 30 m.",
   "p.49 vs p.51: p.49 gives 2280 LPM pumps for D-1 to D-5; p.51 gives 2850 LPM but says 'for D 6', and p.53 gives 2850 LPM for D-7, so these are different sub-divisions, not a contradiction. The p.51 tank line (100,000 Liters for D 1 to D 5) agrees with p.49."
  ]
 },
 {
  "key": "D6",
  "page": 51,
  "needsFact": null,
  "groupCode": "D",
  "subdivision": "D-6",
  "occupancy": "Assembly Buildings, Sub Division D-6 (Multiplex, as named in the tank line)",
  "condition": "Group D: Assembly Buildings Sub Division : D-6 (Not exceeding 30 meter in Height)",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 30,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 200000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2850,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "(a) 100,000 Liters.(D 1 to D 5) (b) 200,000 Liters for Multiplex (D-6)",
    "terraceTankL": "20,000 Liters capacity.",
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2850 LPM and 1 electric pump of 180 LPM (Jockey Pump) for D 6."
   }
  },
  "readingNotes": [
   "p.51: page heading names only D-6, but the Underground water tank line also gives 100,000 Liters for D 1 to D 5; ugTankL uses the D-6 value 200,000 L.",
   "p.51: the heading has no lower height bound, so this row applies to any D-6 building up to 30 m; no page covers D-6 above 30 m."
  ]
 },
 {
  "key": "D7",
  "page": 53,
  "needsFact": null,
  "groupCode": "D",
  "subdivision": "D-7",
  "occupancy": "All other structures, elevated or underground, for assembly of people not covered by sub-divisions D-1 to D-6",
  "condition": "Group D: Assembly Buildings Sub Division: D-7 All other structures, elevated or underground, for assembly of people not covered by sub-divisions D-1 to D-6.",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": null,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2850,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "1,00,000 Liters..",
    "terraceTankL": "20,000 Liters.",
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2850 LPM and 1 electric pump 180 LPM (Jockey Pump)."
   }
  },
  "readingNotes": [
   "p.53: page has no height band; row applies to all D-7 heights.",
   "p.53: item 9 'Manual panel gas flooding - To be provided' has no matching app system column and is not captured.",
   "p.54: closing 'Note: All underground shopping area should be fully air-conditioned.' refers to underground shopping (F-3), not D-7; looks carried over from another page."
  ]
 },
 {
  "key": "E1",
  "page": 55,
  "needsFact": null,
  "groupCode": "E",
  "subdivision": "E-1/E-2/E-3/E-4/E-5",
  "occupancy": "Business Buildings: offices, banks, professional establishments, police stations; laboratories, research, libraries, test houses; computer installations; telep…",
  "condition": "Group E: Business Buildings (Less than 10 meter in Height)",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 10,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 10000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "10,000 Liters. Add 5000 liters if the basement is sprinklered.",
    "pumpTerraceLpm": "Electric pump of capacity 450 LPM. If the basement is sprinklered then 900 LPM."
   },
   "conds": {
    "sprinkler": "Only for basement area if the areas is more than 200 m2."
   }
  },
  "readingNotes": [
   "p. 55 'Less than 10 meter' and p. 57 'Above 10 meter' leave a building of exactly 10 m in no Group E band.",
   "p. 55 Hose Reel and Down comer: 'Provided at all floors (Per 1000 m2).'"
  ]
 },
 {
  "key": "E2",
  "page": 57,
  "needsFact": null,
  "groupCode": "E",
  "subdivision": "E-1/E-2/E-3/E-4/E-5",
  "occupancy": "Business Buildings: offices, banks, professional establishments, police stations; laboratories, research, libraries, test houses; computer installations; telep…",
  "condition": "Group E: Business Buildings (Above 10 meter and up to 15 meter in Height)",
  "minHeightM": 10,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 50000,
   "terraceTankL": 5000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "ugTankL": "50,000 Liters.",
    "terraceTankL": "5000 Liters. Add 5000 liters if the basement is sprinklered.",
    "pumpUgLpm": "a) 1 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump) at ground level",
    "pumpTerraceLpm": "b) 450 LPM at terrace level. Add 450 LPM if the basement is sprinklered.."
   },
   "conds": {
    "sprinkler": "Only for basement area if the areas is more than 200 m2."
   }
  },
  "readingNotes": [
   "p. 57 terrace tank 5000 L is smaller than the 10,000 L required for the lower (<10 m) band on p. 55; printed as is (verified on page image)."
  ]
 },
 {
  "key": "E3",
  "page": 59,
  "needsFact": null,
  "groupCode": "E",
  "subdivision": "E-1/E-2/E-3/E-4/E-5",
  "occupancy": "Business Buildings: offices, banks, professional establishments, police stations; laboratories, research, libraries, test houses; computer installations; telep…",
  "condition": "Group E: Business Buildings (Above 15 meter and up to 24 meter in Height)",
  "minHeightM": 15,
  "minInclusive": false,
  "maxHeightM": 24,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 75000,
   "terraceTankL": 10000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "75,000 Liters.",
    "terraceTankL": "10,000 Liters.",
    "pumpUgLpm": "1 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)."
   }
  },
  "readingNotes": []
 },
 {
  "key": "E4",
  "page": 61,
  "needsFact": null,
  "groupCode": "E",
  "subdivision": "E-1/E-2/E-3/E-4/E-5",
  "occupancy": "Business Buildings: offices, banks, professional establishments, police stations; laboratories, research, libraries, test houses; computer installations; telep…",
  "condition": "Group E: Business Buildings (Above 24 Mts and upto 30 Mts in Height)",
  "minHeightM": 24,
  "minInclusive": false,
  "maxHeightM": 30,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "1,00,000 Liters capacity.",
    "terraceTankL": "20,000 Liters capacity.",
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)."
   }
  },
  "readingNotes": [
   "p. 61 Hose Reel and Wet riser printed as 'Per 1000 Sq.mts.' (no 'Provided at all floors')."
  ]
 },
 {
  "key": "E5",
  "page": 63,
  "needsFact": null,
  "groupCode": "E",
  "subdivision": "E-1/E-2/E-3/E-4/E-5",
  "occupancy": "Business Buildings: offices, banks, professional establishments, police stations; laboratories, research, libraries, test houses; computer installations; telep…",
  "condition": "Group E: Business Buildings (Above 30 meter in Height)",
  "minHeightM": 30,
  "minInclusive": false,
  "maxHeightM": null,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 200000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2850,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "200,000 Liters.",
    "terraceTankL": "20,000 Liters.",
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2850 LPM and 1 electric pump 180 LPM (Jockey Pump)."
   }
  },
  "readingNotes": [
   "p. 63 main pump capacity printed 2850 LPM (verified on page image); every other band in this range uses 2280 LPM. Confirm with client whether 2850 is intended."
  ]
 },
 {
  "key": "F1",
  "page": 65,
  "needsFact": "Band applies only to a Ground + 1 storey building; the survey does not record the number of storeys.",
  "groupCode": "F",
  "subdivision": "F-1/F-2",
  "occupancy": "Mercantile Buildings: shops, stores, departmental stores, markets (F-1 area upto 500 m2; F-2 area more than 500 m2)",
  "condition": "Group F: Mercantile Buildings (Less than 15 meter in Height, Ground + 1 storey with total covered area not exceeding 500 sq.mts )",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": 500,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "5000 Liters. Add 5000 liters if the basement is sprinklered.",
    "pumpTerraceLpm": "450 LPM. If the basement is sprinklered then 900 LPM."
   },
   "conds": {
    "sprinkler": "Only for basement area if the area is more than 200 m2"
   }
  },
  "readingNotes": [
   "p. 65 'total covered area not exceeding 500 sq.mts' was mapped to total built-up area <= 500 m2; confirm this reading.",
   "p. 65 page lists both F-1 (upto 500 m2) and F-2 (more than 500 m2) although the band caps total covered area at 500 sq.mts; F-2 cannot fall in this band if area means the same thing.",
   "p. 65 MCP printed 'Not required'.",
   "Group F: 'Less than 15 meter' (p. 65/67/69) and 'Above 15 meter' (p. 71) leave a building of exactly 15 m in no Group F band."
  ]
 },
 {
  "key": "F2",
  "page": 67,
  "needsFact": "Band applies only to a Ground + 1 storey building; the survey does not record the number of storeys (and 'covered area' may not mean total built-up area).",
  "groupCode": "F",
  "subdivision": "F-1/F-2",
  "occupancy": "Mercantile Buildings: shops, stores, departmental stores, markets (F-1 area upto 500 m2; F-2 area more than 500 m2)",
  "condition": "Group F: Mercantile Buildings (Less than 15 meter in Height, Ground + 1 storey covered area exceeding 500 sq.mts )",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": 500,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 25000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 900,
   "notes": {},
   "printed": {
    "terraceTankL": "25,000 Liters.",
    "pumpTerraceLpm": "900 LPM ."
   },
   "conds": {
    "sprinkler": "Only for basement area if the area is more than 200 m2"
   }
  },
  "readingNotes": [
   "p. 67 heading says 'covered area exceeding 500 sq.mts' (no 'total'); mapped to total built-up area > 500 m2; confirm.",
   "p. 67 item number 4 is used twice (Fire Service Inlet and MCP).",
   "p. 67 terrace tank 25,000 L is larger than the 10,000 L for the taller 'more than Ground + 1 storey' band on p. 69; printed as is.",
   "p. 67 lists both F-1 (upto 500 m2) and F-2 although the band requires covered area exceeding 500 sq.mts."
  ]
 },
 {
  "key": "F3",
  "page": 69,
  "needsFact": "Band applies only to buildings of more than Ground + 1 storey; the survey does not record the number of storeys.",
  "groupCode": "F",
  "subdivision": "F-1/F-2",
  "occupancy": "Mercantile Buildings: shops, stores, departmental stores, markets (F-1 area upto 500 m2; F-2 area more than 500 m2)",
  "condition": "Group F: Mercantile Buildings (Less than 15 meter in Height, more than Ground + 1 storey)",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 10000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 900,
   "notes": {},
   "printed": {
    "terraceTankL": "10,000 Liters capacity.",
    "pumpTerraceLpm": "900 LPM Terrace pump"
   },
   "conds": {
    "sprinkler": "Only for basement area if the area is more than 200 m2"
   }
  },
  "readingNotes": [
   "F1, F2 and F3 all cover height < 15 m and differ only by storeys/covered area, so without a storey count all three overlap for a survey under 15 m."
  ]
 },
 {
  "key": "F4",
  "page": 71,
  "needsFact": null,
  "groupCode": "F",
  "subdivision": "F-1/F-2",
  "occupancy": "Mercantile Buildings: shops, stores, departmental stores, markets (F-1 area upto 500 m2; F-2 area more than 500 m2)",
  "condition": "Group F: Mercantile Buildings (Above 15 meter but not exceeding 24 meter in Height)",
  "minHeightM": 15,
  "minInclusive": false,
  "maxHeightM": 24,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 10000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "100,000 Liters.",
    "terraceTankL": "10,000 Liters.",
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)."
   }
  },
  "readingNotes": [
   "p. 71 Hose Reel printed 'Provided bat all floors (Per 1000 m2).' (typo 'bat')."
  ]
 },
 {
  "key": "F5",
  "page": 73,
  "needsFact": null,
  "groupCode": "F",
  "subdivision": "F-1/F-2",
  "occupancy": "Mercantile Buildings: shops, stores, departmental stores, markets (F-1 area upto 500 m2; F-2 area more than 500 m2)",
  "condition": "Group F: Mercantile Buildings (Above 24 meter but not exceeding 30 meter in Height)",
  "minHeightM": 24,
  "minInclusive": false,
  "maxHeightM": 30,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 150000,
   "terraceTankL": 10000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "150,000 Liters.",
    "terraceTankL": "10,000 Liters.",
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)."
   }
  },
  "readingNotes": [
   "Pages 55-76 have no Group F (F-1/F-2) band above 30 m."
  ]
 },
 {
  "key": "F6",
  "page": 75,
  "needsFact": null,
  "groupCode": "F",
  "subdivision": "F-3",
  "occupancy": "Mercantile Buildings: underground shopping centers, incl. storage and service facilities incidental to the sale of merchandise in the same building",
  "condition": "Group F: Mercantile Buildings",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": null,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 150000,
   "terraceTankL": 10000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "150,000 Liters.",
    "terraceTankL": "10,000 Liters.",
    "pumpUgLpm": "2 electric and 1 diesel pump of each capacity 2280 LPM and 1 electric pump 180 LPM (Jockey Pump)."
   }
  },
  "readingNotes": [
   "p. 75 F-3 page has no height or area band; heading is only 'Group F: Mercantile Buildings'.",
   "p. 75 printed 'incidental to the sale or merchandise' (likely 'of')."
  ]
 },
 {
  "key": "G1",
  "page": 77,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-1",
  "occupancy": "Low Hazard Industries (Service station, Canning Factories, Confectionery Manufacturing, Engineering workshop, etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Up to 18M Built up area 100Sq.mt (1000sft) Sub Division G1 – (Above 18M Height not permitted) .Low Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 18,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": 100,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "NR",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "5000 liters if the basement is provided with sprinkler system",
    "pumpTerraceLpm": "450 LPM if Basement is provided with sprinkler system"
   },
   "conds": {
    "extinguisher": "Min 2Nos Per Floor of 100 m2 or 6 Buckets of Water and Sand.",
    "sprinkler": "Only for Basement area if the area is more than 200 m2.",
    "terraceTankL": "5000 liters if the basement is provided with sprinkler system",
    "pumpTerraceLpm": "450 LPM if Basement is provided with sprinkler system"
   }
  },
  "readingNotes": [
   "p.77: heading says \"Built up area 100Sq.mt (1000sft)\" without \"up to\"; read as up to 100 m2 because p.78 starts at \"more than 100 m2\".",
   "p.77: fire pump location is not printed; entered as terrace pump because the only tank on the page is the terrace tank."
  ]
 },
 {
  "key": "G2",
  "page": 78,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-1",
  "occupancy": "Low Hazard Industries (Service station, Canning Factories, Confectionery Manufacturing, Engineering workshop, etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Up to 18M- Built up area more than 100 m2 and up to 500 m2. Sub Division G1 – (Above 18M Height not permitted). Low Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 18,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": 100,
  "maxAreaSqm": 500,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "5000 liters. Add 5000 liters if the basement is provided with sprinkler system.",
    "pumpTerraceLpm": "450 LPM at terrace level"
   },
   "conds": {
    "sprinkler": "Only for Basement area if the area is more than 200 m2."
   }
  },
  "readingNotes": [
   "p.78: down comer is listed twice (item 2 \"Hose Reel Assembly, Down comer System Per 1000 m2\" and item 3 \"To be provided covering all blocks.\")."
  ]
 },
 {
  "key": "G3",
  "page": 79,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-1",
  "occupancy": "Low Hazard Industries (Service station, Canning Factories, Confectionery Manufacturing, Engineering workshop, etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Up to 18M & Built up Area more than 500 m2 Sub Division G1 – (Above 18M Height not permitted). Low Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 18,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": 500,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "R",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 10000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "pumpUgLpm": "One Electrical and a diesel pump of each capacity 2280 LPM and One electrical pump of capacity 180 LPM (Jockey pump)"
   }
  },
  "readingNotes": [
   "p.79: automatic detection is \"At each Floor in consultation with Fire Department\"; entered as R. No MCP is listed."
  ]
 },
 {
  "key": "G4",
  "page": 80,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-2",
  "occupancy": "Moderate Hazard Industries (Aluminum Factories, Bakeries and Biscuit Factories, Cable Manufacturing, Coir Factories and etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Up to 18M Built up Area 100Sqm (1000sft) Sub Division G2– (Above 18M Height not permitted).Moderate Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 18,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": 100,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 10000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "pumpTerraceLpm": "450 LPM in case of built up area is up to 100 m2. 900 LPM in case of built up area is up to 500 m2."
   },
   "conds": {
    "extinguisher": "Min 2Nos Per Floor of 100 m2"
   }
  },
  "readingNotes": [
   "p.80: one page covers two bands (\"Built up Area 100Sqm (1000sft)\" and \"Built up area 100sqm to 500 sqm\"); split into G4/G5 on the pump figure only; 100 m2 is in both headings, assigned to G4.",
   "p.80: fire pump location is not printed; entered as terrace pump because the only tank on the page is the terrace tank."
  ]
 },
 {
  "key": "G5",
  "page": 80,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-2",
  "occupancy": "Moderate Hazard Industries (Aluminum Factories, Bakeries and Biscuit Factories, Cable Manufacturing, Coir Factories and etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Up to 18M Built up area 100sqm to 500 sqm Sub Division G2– (Above 18M Height not permitted).Moderate Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 18,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": 100,
  "maxAreaSqm": 500,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 10000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 900,
   "notes": {},
   "printed": {
    "pumpTerraceLpm": "450 LPM in case of built up area is up to 100 m2. 900 LPM in case of built up area is up to 500 m2."
   },
   "conds": {
    "extinguisher": "Min 2Nos Per Floor of 100 m2"
   }
  },
  "readingNotes": [
   "p.80: same page as G4; heading \"100sqm to 500 sqm\" overlaps G4 at 100 m2 and p.81 (\"500 m2 and up to 1000 m2\") at 500 m2.",
   "p.80: fire pump location is not printed; entered as terrace pump because the only tank on the page is the terrace tank."
  ]
 },
 {
  "key": "G6",
  "page": 81,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-2",
  "occupancy": "Moderate Hazard Industries (Aluminum Factories, Bakeries and Biscuit Factories, Cable Manufacturing, Coir Factories and etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Up to 18M III) Built up Area 500 m2 and up to 1000 m2 Sub Division G2– (Above 18M Height not permitted).Moderate Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 18,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": 500,
  "maxAreaSqm": 1000,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 75000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "75000 liters in case of build up area is up to 1000 m2.",
    "pumpUgLpm": "One Electrical and a diesel pump of each capacity 2280 LPM and One electrical pump of capacity 180 LPM (Jockey pump)"
   },
   "conds": {
    "extinguisher": "Min 4Nos Per Floor",
    "wetRiser": "Per 500 m2 Building above 15M in Height."
   }
  },
  "readingNotes": [
   "p.81: heading \"Built up Area 500 m2 and up to 1000 m2\" includes 500 m2, which p.80 also covers; minAreaSqm 500 entered as exclusive.",
   "p.81: one page covers bands III and IV; split into G6/G7 on the underground tank figure only.",
   "p.81: automatic detection is \"At each floors consultation with fire departments.\"; entered as R."
  ]
 },
 {
  "key": "G7",
  "page": 81,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-2",
  "occupancy": "Moderate Hazard Industries (Aluminum Factories, Bakeries and Biscuit Factories, Cable Manufacturing, Coir Factories and etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Up to 18M IV) Built up area more than 1000 m2 Sub Division G2– (Above 18M Height not permitted).Moderate Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 18,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": 1000,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "100000 liters in case of build up area is more than 1000 m2",
    "pumpUgLpm": "One Electrical and a diesel pump of each capacity 2280 LPM and One electrical pump of capacity 180 LPM (Jockey pump)"
   },
   "conds": {
    "extinguisher": "Min 4Nos Per Floor",
    "wetRiser": "Per 500 m2 Building above 15M in Height."
   }
  },
  "readingNotes": [
   "p.81: automatic detection is \"At each floors consultation with fire departments.\"; entered as R."
  ]
 },
 {
  "key": "G8",
  "page": 82,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-3",
  "occupancy": "High Hazard Industries (Chemical Industries, Bulk storage of flammable liquids, Petroleum Factories and etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Up to 15 Meter I) Built up Area Upto 50 sqm Sub Division G3 – (Above 15M Height not permitted).High Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": 50,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "5000 liters (up to built up area 150 m2)",
    "pumpTerraceLpm": "450 LPM at terrace level"
   }
  },
  "readingNotes": [
   "p.82: automatic detection \"(a) Not required in case of built up area up to 50 m2\"; entered as NR for this band.",
   "p.82: sprinklers \"Required for the entire building irrespective of built up area\", even at 50 m2.",
   "p.82: item number 4 repeats (sprinkler and terrace tank)."
  ]
 },
 {
  "key": "G9",
  "page": 82,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-3",
  "occupancy": "High Hazard Industries (Chemical Industries, Bulk storage of flammable liquids, Petroleum Factories and etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Up to 15 Meter II) Builtup area more than 50 sqm and up to 150 sqm Sub Division G3 – (Above 15M Height not permitted).High Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": 50,
  "maxAreaSqm": 150,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "R",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "R",
   "ugTankL": null,
   "terraceTankL": 5000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "terraceTankL": "5000 liters (up to built up area 150 m2)",
    "pumpTerraceLpm": "450 LPM at terrace level"
   }
  },
  "readingNotes": [
   "p.82: automatic detection \"(b) Required in case of built up area exceeds 50 m2\"; entered as R for this band."
  ]
 },
 {
  "key": "G10",
  "page": 83,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-3",
  "occupancy": "High Hazard Industries (Chemical Industries, Bulk storage of flammable liquids, Petroleum Factories and etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Up to 15M III) Built up Area more than 150 m2 and up to 300 m2 Sub Division G3 – (Above 15M Height not permitted).High Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": 150,
  "maxAreaSqm": 300,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "R",
   "ugTankL": 25000,
   "terraceTankL": 10000,
   "pumpUgLpm": 1620,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "ugTankL": "25000 liters for built up area up to 300 m2",
    "terraceTankL": "10000 liters for built up area up to 300 m2 area",
    "pumpUgLpm": "(a) At ground :One Electrical and a diesel pump of each capacity 1620 LPM and One electrical pump of capacity 180 LPM.",
    "pumpTerraceLpm": "At Terrace:450 LPM for area up to 300 m2"
   },
   "conds": {
    "extinguisher": "Min 4Nos Per Floor"
   }
  },
  "readingNotes": [
   "p.83: yard hydrants \"(a) Not required for the built up area up to 300 m2\"; entered as NR for this band.",
   "p.83: automatic detection is \"At each floors consultation with fire departments.\"; entered as R."
  ]
 },
 {
  "key": "G11",
  "page": 83,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-3",
  "occupancy": "High Hazard Industries (Chemical Industries, Bulk storage of flammable liquids, Petroleum Factories and etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Up to 15M IV) Built up area more than 300 m2 up to 500 m2 Sub Division G3 – (Above 15M Height not permitted).High Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": 300,
  "maxAreaSqm": 500,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "R",
   "ugTankL": 50000,
   "terraceTankL": 20000,
   "pumpUgLpm": 1620,
   "pumpTerraceLpm": 900,
   "notes": {},
   "printed": {
    "ugTankL": "50000 liters for more than 300 m2 area",
    "terraceTankL": "20000 liters for more than 300 m2 area",
    "pumpUgLpm": "(b) At ground :One Electrical and a diesel pump of each capacity 1620 LPM and One electrical pump of capacity 180 LPM.",
    "pumpTerraceLpm": "At Terrace:900 LPM for area up to 500 m2"
   },
   "conds": {
    "extinguisher": "Min 4Nos Per Floor"
   }
  },
  "readingNotes": [
   "p.83: yard hydrants \"(b) Provided if the built up area exceeds 300 m2\"; entered as R for this band.",
   "p.83: automatic detection is \"At each floors consultation with fire departments.\"; entered as R."
  ]
 },
 {
  "key": "G12",
  "page": 85,
  "needsFact": null,
  "groupCode": "G",
  "subdivision": "G-3",
  "occupancy": "High Hazard Industries (Chemical Industries, Bulk storage of flammable liquids, Petroleum Factories and etc., Refer NBC Annex – B)",
  "condition": "Group G: Industrial Building. Above 15 mtrs in height not permitted. V) Built up area more than 500 sqm Sub Division G3 –High Hazard Industries",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": 500,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 20000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": 900,
   "notes": {},
   "printed": {
    "pumpUgLpm": "One Electrical and a diesel pump of each capacity 2280 LPM and One electrical pump of capacity 180 LPM Jockey pump.",
    "pumpTerraceLpm": "(900 LPM Terrace Pump)"
   },
   "conds": {
    "extinguisher": "Min 4Nos Per Floor"
   }
  },
  "readingNotes": [
   "p.85: automatic detection is \"At each floors consultation with fire departments.\"; entered as R."
  ]
 },
 {
  "key": "H1",
  "page": 87,
  "needsFact": "Band depends on the covered area (less than 250 m2), which the survey does not record; total built-up area is not the same fact.",
  "groupCode": "H",
  "subdivision": "H",
  "occupancy": "Storage Building: Cold storage, fright depots, store houses, garages and etc.,",
  "condition": "Storage Building. Above 15 meters in height not permitted. I) Below 15 meters in Height and covered area less than 250 m2",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "NR",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "NR",
   "ugTankL": 25000,
   "terraceTankL": 5000,
   "pumpUgLpm": 1620,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "25000 liters",
    "terraceTankL": "5000 liters",
    "pumpUgLpm": "One electric and a diesel pump of each capacity 1620 LPM and a electric pump of capacity 180 LPM jockey pump."
   }
  },
  "readingNotes": [
   "p. 87: 'fright depots' is printed (likely 'freight').",
   "p. 87-90: H bands are 'covered area less than 250 m2' and 'more than 250 m2'; exactly 250 m2 is not covered by either band.",
   "p. 87-90: Group H says 'Above 15 meters in height not permitted' but all bands are 'Below 15 meters', so a building of exactly 15 m matches no H row.",
   "p. 87: a terrace tank (5000 liters) is listed but no wet riser or terrace pump."
  ]
 },
 {
  "key": "H2",
  "page": 88,
  "needsFact": "Band depends on covered area (more than 250 m2) and on the building being Ground floor only; the survey records neither.",
  "groupCode": "H",
  "subdivision": "H",
  "occupancy": "Storage Building: Cold storage, fright depots, store houses, garages and etc.,",
  "condition": "Storage Building. Above 15 meters in height not Permitted. II) Below 15 meters in Height and covered area more than 250 m2. i) Ground floor only.",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "R",
   "ugTankL": 50000,
   "terraceTankL": 10000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "ugTankL": "(a) 50000 liters for Ground floor only.",
    "terraceTankL": "10000 liters.",
    "pumpUgLpm": "One electric and a diesel pump of each capacity 2280 LPM and a electric pump of capacity 180 LPM jockey pump.",
    "pumpTerraceLpm": "(b) At terrace level: 450 LPM"
   }
  },
  "readingNotes": [
   "p. 88: one page covers 'i) Ground floor only. ii) Ground plus one Floor.' and differs only in the underground tank, so it is split into H2 and H3.",
   "p. 88: page title reads 'Requirements of Fire Safety Installations and Life Safety Measures for Various Categories' (other pages say 'Arrangements ... Various Uses of Buildings').",
   "p. 88: pump text printed as '(a) Ground level: One electric and a diesel pump ...'; the '(a) Ground level: ' prefix is dropped in figurePrinted to fit 120 chars."
  ]
 },
 {
  "key": "H3",
  "page": 88,
  "needsFact": "Band depends on covered area (more than 250 m2) and on the building being Ground plus one floor; the survey records neither.",
  "groupCode": "H",
  "subdivision": "H",
  "occupancy": "Storage Building: Cold storage, fright depots, store houses, garages and etc.,",
  "condition": "Storage Building. Above 15 meters in height not Permitted. II) Below 15 meters in Height and covered area more than 250 m2. ii) Ground plus one Floor.",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "R",
   "ugTankL": 75000,
   "terraceTankL": 10000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "ugTankL": "(b) 75000 liters for Ground + one floor.",
    "terraceTankL": "10000 liters.",
    "pumpUgLpm": "One electric and a diesel pump of each capacity 2280 LPM and a electric pump of capacity 180 LPM jockey pump.",
    "pumpTerraceLpm": "(b) At terrace level: 450 LPM"
   }
  },
  "readingNotes": [
   "p. 88: split from the same page as H2; only the underground tank differs.",
   "p. 88: pump text printed as '(a) Ground level: One electric and a diesel pump ...'; the '(a) Ground level: ' prefix is dropped in figurePrinted to fit 120 chars."
  ]
 },
 {
  "key": "H4",
  "page": 90,
  "needsFact": "Band depends on covered area (more than 250 m2) and on the building having more than Ground plus one floor; the survey records neither.",
  "groupCode": "H",
  "subdivision": "H",
  "occupancy": "Storage Building: Cold storage, fright depots, store houses, garages and etc.,",
  "condition": "Storage Building. Above 15 meters in height not permitted. ii)Below 15 meters in Height and covered area more than 250 m2. iii)More than Ground plus one floor.",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": false,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "NR",
   "autoDetection": "R",
   "ugTankL": 100000,
   "terraceTankL": 10000,
   "pumpUgLpm": 2280,
   "pumpTerraceLpm": 450,
   "notes": {},
   "printed": {
    "ugTankL": "100000 liters.",
    "terraceTankL": "10000 liters.",
    "pumpUgLpm": "One electric and a diesel pump of each capacity 2280 LPM and a electric pump of capacity 180 LPM jockey pump.",
    "pumpTerraceLpm": "(b) At Terrace level: 450 LPM"
   }
  },
  "readingNotes": [
   "p. 90: heading numbered 'ii)' in lowercase while p. 88 uses 'II)' for the same band; the storey item is 'iii)', continuing i) and ii) from p. 88.",
   "p. 90: pump text printed as '(a) At ground level: One electric and a diesel pump ...'; the '(a) At ground level: ' prefix is dropped in figurePrinted to fit 120 chars."
  ]
 },
 {
  "key": "J1",
  "page": 92,
  "needsFact": "Band depends on the building being single storey, which the survey does not record.",
  "groupCode": "J",
  "subdivision": "J",
  "occupancy": "Storage, Handling, Manufacture or Processing of highly combustible or explosive materials or products which are liable to burn with extreme rapidity. (...)",
  "condition": "Hazardous Building. Above 15 meters in height not Permitted. 1) Single storey Building",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "NR",
   "downComer": "NR",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": null,
   "terraceTankL": null,
   "pumpUgLpm": null,
   "pumpTerraceLpm": null,
   "notes": {},
   "printed": {
    "ugTankL": "Minimum 4 hrs fire fighting requirements",
    "pumpUgLpm": "Pump capacity shall be based on the covered area of the building"
   }
  },
  "readingNotes": [
   "p. 92: underground tank and pump are printed as rules, not numbers ('Minimum 4 hrs fire fighting requirements'; 'Pump capacity shall be based on the covered area of the building'), so ugTankL and pumpUgLpm are null; the printed text is kept in figurePrinted.",
   "p. 92: occupancy is 225 chars, cut to its first sentence to fit 160 chars. Full: 'Storage, Handling, Manufacture or Processing of highly combustible or explosive materials or products which are liable to burn with extreme rapidity. Highly toxic, corrosive alkalis, acids or other liquids and etc., refer NBC'.",
   "p. 92: max height 15 m taken from 'Above 15 meters in height not Permitted' (15 m itself permitted).",
   "p. 92-93: J1 and J2 bands overlap on height (both up to 15 m); they differ only by storeys, which the survey does not record."
  ]
 },
 {
  "key": "J2",
  "page": 93,
  "needsFact": "Band depends on the building having more than one floor, which the survey does not record.",
  "groupCode": "J",
  "subdivision": "J",
  "occupancy": "Storage, Handling, Manufacture or Processing of highly combustible or explosive materials or products which are liable to burn with extreme rapidity. (...)",
  "condition": "Hazardous Building. Above 15 meters in height not Permitted. 2) More than one floor building but not exceeding 15meter in height.",
  "minHeightM": null,
  "minInclusive": false,
  "maxHeightM": 15,
  "maxInclusive": true,
  "minRooms": null,
  "maxRooms": null,
  "minAreaSqm": null,
  "maxAreaSqm": null,
  "requirements": {
   "extinguisher": "R",
   "hoseReel": "R",
   "wetRiser": "R",
   "downComer": "R",
   "yardHydrant": "R",
   "sprinkler": "R",
   "manualAlarm": "R",
   "autoDetection": "R",
   "ugTankL": null,
   "terraceTankL": 50000,
   "pumpUgLpm": null,
   "pumpTerraceLpm": 900,
   "notes": {},
   "printed": {
    "ugTankL": "Minimum 4 hrs fire fighting requirements",
    "terraceTankL": "50000 liters",
    "pumpUgLpm": "Ground Pump capacity shall be based on the covered area of the building.",
    "pumpTerraceLpm": "900 LPM Terrace level pump."
   },
   "conds": {
    "extinguisher": "Min 2Nos Per Floor / Depends upon the floor area and Hazard"
   }
  },
  "readingNotes": [
   "p. 93: underground tank ('Minimum 4 hrs fire fighting requirements') and ground pump ('based on the covered area of the building') are not numbers, so ugTankL and pumpUgLpm are null.",
   "p. 93: 'Wet Riser System cum Down comer System' sets both wetRiser and downComer.",
   "p. 93: 'Provide (Per 500 m2)' for hose reel (typo for 'Provided'). Yard hydrant 'All around the Building at 30 Mt. Interval'; MCP 'Provided near the exit doors' (placement, not a condition).",
   "p. 94: 'Dependents upon the type of construction...' printed under Means of Escape (life safety, ignored).",
   "p. 93: occupancy cut to its first sentence to fit 160 chars; full text as on p. 92."
  ]
 }
];
