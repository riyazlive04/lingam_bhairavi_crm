import type { HelpTranslations } from "../i18n";

/** Tamil help text for screens/v3-nbc.ts (same routes and topic ids). Maintainer: Sirah Digital. */
export const taNbc: HelpTranslations = {
  "screens": {
    "/site-surveys": {
      "title": "Site survey & NBC",
      "intro": "ஒவ்வொரு site survey-ம் அதன் NBC check-உடனும், அது எந்த நிலையில் உள்ளது என்பதுடனும் இங்கே: Draft, Owner-க்காக காத்திருக்கிறது, approved அல்லது quoted."
    },
    "/site-surveys/new": {
      "title": "New site survey",
      "intro": "Building-லேயே கேள்விகளுக்கு பதில் சொல்லுங்கள், ஒவ்வொரு முறையும் ஒரு சிறிய step. Phone-லும் வேலை செய்யும்."
    },
    "/site-surveys/[id]": {
      "title": "Site survey",
      "intro": "இந்த building-க்கான NBC recommendation, Owner-ன் Approval, Draft Quotation."
    },
    "/site-surveys/rules": {
      "title": "NBC rule table",
      "intro": "Survey பயன்படுத்தும் NBC 2016 Part 4 Table 7-ன் row-கள். Owner மட்டுமே இவற்றை மாற்ற முடியும்."
    }
  },
  "topics": {
    "site-surveys-find": {
      "title": "ஒரு survey-ஐ கண்டுபிடித்து அது எந்த நிலையில் உள்ளது என்று பாருங்கள்",
      "summary": "Owner-க்காக என்ன காத்திருக்கிறது, எது Quotation-க்கு ready என்று பார்க்க Status pill-களை பயன்படுத்துங்கள்.",
      "steps": [
        "Owner இன்னும் confirm செய்யாத survey-களை பார்க்க “Awaiting owner” கிளிக் செய்யுங்கள்.",
        "“NBC check” column ஒவ்வொரு survey-க்கும் “Clear” அல்லது “Owner review” காட்டும்.",
        "திறக்க ஒரு survey number-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "site-surveys-fill": {
      "title": "Building-ல் site survey-ஐ நிரப்புங்கள்",
      "summary": "கொடுத்த கேள்விகளுக்கு பதில் சொல்லுங்கள், தேவையான fire protection system-களை NBC check list செய்யும்.",
      "steps": [
        "Customer-ஐ தேர்ந்தெடுங்கள், அல்லது புதியவரை சேருங்கள்.",
        "Project பெயரை டைப் செய்யுங்கள்.",
        "Building எந்த மாநிலத்தில் உள்ளது என்று தேர்ந்தெடுங்கள். Tamil Nadu தேர்ந்தெடுத்தால் NBC-க்கு பக்கத்தில் மாநில fire rules சேரும்.",
        "“Next” கிளிக் செய்து, building எதற்கு பயன்படுகிறது என்று தேர்ந்தெடுங்கள், பிறகு building வகையை தேர்ந்தெடுங்கள்.",
        "“Building”-ல், தரையில் இருந்து terrace floor வரை உயரத்தை டைப் செய்யுங்கள். Client feet அல்லது sq ft-ல் சொன்னால் அதற்கு மாற்றுங்கள்.",
        "“Access and power”-ல், ஒவ்வொரு பக்கமும் உள்ள setback-களையும் LT அல்லது HT supply-யையும் டைப் செய்யுங்கள்.",
        "கடைசி step-ல், preview-ஐ check செய்து, “Save and see recommendation” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Client சொல்வது போலவே area-வை டைப் செய்யலாம், உதாரணமாக 1.5 lakh sq ft.",
        "Building வகை உறுதியாக தெரியவில்லை என்றால், “Not sure” தேர்ந்தெடுங்கள். Owner முடிவு செய்வார்.",
        "Survey-ஐ ஒரு Lead-உடன் link செய்ய, அந்த Lead-ல் இருந்து தொடங்குங்கள்."
      ]
    },
    "site-surveys-read": {
      "title": "Recommendation-ஐ படியுங்கள்",
      "summary": "எந்த system-கள் தேவை, தண்ணீர் மற்றும் pump அளவுகள், Owner எதை check செய்ய வேண்டும் என்று பாருங்கள்.",
      "steps": [
        "ஒவ்வொரு system-ம் “Required”, “Not required” அல்லது “Check” என்று காட்டும்.",
        "“Clear” என்றால் ஒரு NBC row notes இல்லாமல் பொருந்துகிறது. “Owner review” என்றால் Owner பார்க்க வேண்டும்.",
        "பயன்படுத்திய NBC Table 7 row-ஐ இந்த வரி காட்டும்.",
        "Water tank, pump அளவுகள் அதே row-ல் இருந்து வருகின்றன.",
        "Table முடிவு செய்ய முடியாதவற்றை “Checks for the owner” list செய்யும்.",
        "இந்த building-க்கான drawings, site photos. திறக்க ஒன்றை கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "System rule table-ன் row-களை மட்டுமே பயன்படுத்தும். ஒரு requirement-ஐ ஒருபோதும் ஊகிக்காது.",
        "Building உள்ள மாநிலத்துக்கு state rules load செய்யப்பட்டிருந்தால், இரண்டாவது section அவற்றை NBC-க்கு பக்கத்தில் காட்டும். இரண்டும் வேறுபடும் இடத்தில் Owner தேர்ந்தெடுப்பார்.",
        "“Add drawings or photos” Phone அல்லது computer-ல் இருந்து files-ஐ எடுக்கும். Phone photos Upload-க்கு முன் சிறியதாக்கப்படும். ஒவ்வொன்றும் 4 MB வரை, 15 files வரை."
      ]
    },
    "site-surveys-send": {
      "title": "Survey-ஐ Owner-க்கு அனுப்புங்கள்",
      "summary": "பதில்கள் முழுமையானதும், Owner-ன் ஆம் அல்லது இல்லை பதிலுக்கு survey-ஐ அனுப்புங்கள்.",
      "steps": [
        "ஏதாவது விடுபட்டிருந்தால் “Edit answers” கிளிக் செய்யுங்கள்.",
        "“Send for owner approval” கிளிக் செய்யுங்கள்."
      ]
    },
    "site-surveys-approve": {
      "title": "Owner-ஆக ஒரு recommendation-ஐ Approve செய்யுங்கள்",
      "summary": "List-க்கு ஆம் சொல்லுங்கள், அல்லது எந்த system-ஐயும் மாற்றி ஒரு note சேருங்கள்.",
      "steps": [
        "முதலில் “Checks for the owner” படியுங்கள்.",
        "List சரியாக இருந்தால், “Approve as recommended” கிளிக் செய்யுங்கள்.",
        "ஒரு system-ஐ மாற்ற, “Change systems” திறந்து “Required” அல்லது “Not required” தேர்ந்தெடுங்கள்.",
        "என்ன மாற்றினீர்கள் என்று ஒரு சிறிய note எழுதுங்கள்.",
        "“Change and approve” கிளிக் செய்யுங்கள்."
      ]
    },
    "site-surveys-quote": {
      "title": "Survey-ல் இருந்து Quotation உருவாக்குங்கள்",
      "summary": "Approval-க்கு பிறகு, தேவையான ஒவ்வொரு system-க்கும் ஒரு section உடன் Draft Quotation உருவாக்குங்கள்.",
      "steps": [
        "Approve ஆன system list-ஐ check செய்யுங்கள்.",
        "“Create draft quotation” கிளிக் செய்யுங்கள்.",
        "Quotation Draft-ஆக திறக்கும். அனுப்புவதற்கு முன் quantity-களை டைப் செய்து விலைகளை check செய்யுங்கள்.",
        "ஒரு page recommendation-ஐ அனுப்ப “Print for client” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Standard BOQ இல்லாத system-க்கு அளக்க வேண்டிய ஒரு line கிடைக்கும், அதனால் எதுவும் விடுபடாது."
      ]
    },
    "site-surveys-rules": {
      "title": "Rule table-ஐ update செய்யுங்கள்",
      "summary": "ஒரு row-ஐ edit செய்யுங்கள், printed table-ல் இருந்து row சேருங்கள், அல்லது ஒரு row-ஐ off செய்யுங்கள்.",
      "steps": [
        "Row-கள் occupancy வாரியாக group செய்யப்பட்டிருக்கும், ஒவ்வொரு system-க்கும் R அல்லது NR இருக்கும்.",
        "ஒரு cell, அளவு அல்லது note number-ஐ மாற்ற, அந்த row-ல் “Edit” கிளிக் செய்யுங்கள்.",
        "Printed table-ல் இருந்து புதிய row டைப் செய்ய “Add rule” கிளிக் செய்யுங்கள்.",
        "Draft Quotation-களுக்கு பயன்படும், ஒவ்வொரு system-க்கான standard BOQ-ஐ தேர்ந்தெடுங்கள்.",
        "“Save quotation settings” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Survey-ல் யாராவது “Check again” கிளிக் செய்யும் போது, open survey-கள் மாற்றத்தை எடுத்துக்கொள்ளும்.",
        "ஒரு state rule சேர்க்க, “Applies in”-ஐ மாநிலமாகவும், “Source name”-ஐ act-ஆகவும் set செய்யுங்கள், உதாரணமாக TN Fire Act."
      ]
    }
  }
};
