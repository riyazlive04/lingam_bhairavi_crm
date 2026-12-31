import type { HelpTranslations } from "../i18n";

/** Tamil help text for screens/v3-advisor.ts (same routes and topic ids). Maintainer: Sirah Digital. */
export const taAdvisor: HelpTranslations = {
  "screens": {
    "/purchase-advisor": {
      "title": "What to buy",
      "intro": "உங்கள் open Order-களுக்கு எந்த item-கள் குறையும், எத்தனை வாங்க வேண்டும், எந்த Vendor-ஐ கூப்பிட வேண்டும் என்று உங்கள் சொந்த Purchase history வைத்து காட்டும். இது suggestion மட்டும் தான். PO-ஐ நீங்கள் தான் போட வேண்டும்."
    },
    "/purchase-advisor/items/[id]": {
      "title": "Item advice",
      "intro": "ஒரு item வாங்குவது பற்றி எல்லாமே: Vendor-களை பக்கத்தில் பக்கத்தில் ஒப்பிடலாம், வருடம் முழுவதும் வாங்கும் விலை, அந்த item தேவைப்படும் Order-கள்."
    }
  },
  "topics": {
    "advisor-short-now": {
      "title": "எந்த item-கள் குறையும் என்று பாருங்கள்",
      "summary": "Stock-லும் order-லும் இருப்பதை விட open Customer Order-களுக்கு அதிகம் தேவைப்படும் item-களை கண்டுபிடியுங்கள்.",
      "steps": [
        "இப்போது எத்தனை item-கள் குறைவாக இருக்கின்றன என்று இந்த count காட்டும்.",
        "List பார்க்க “Short now” திறங்கள்.",
        "ஒவ்வொரு row-ம் ஒரு item. மிக அவசரமான Order முதலில் வரும்.",
        "இவை தான் குறையும் Order-கள். பழைய Order-க்கு Stock முதலில் கிடைக்கும்.",
        "யாரிடம் வாங்க வேண்டும், ஏன் என்று படியுங்கள்."
      ],
      "tips": [
        "கையில் உள்ள Stock-ம், இன்னும் வராத Vendor PO-களும் supply-ஆக கணக்கில் வரும்.",
        "ஒரு Customer Order-ஐ cancel செய்தால் அதன் Stock உடனே free ஆகும்."
      ]
    },
    "advisor-raise-po": {
      "title": "Suggest செய்த Vendor-க்கு PO போடுங்கள்",
      "summary": "Vendor-ம் quantity-யும் ஏற்கனவே நிரப்பிய புதிய PO-ஐ திறந்து, check செய்து Save செய்யுங்கள்.",
      "steps": [
        "Suggest செய்த Vendor-ஐயும் கொடுத்த காரணத்தையும் check செய்யுங்கள்.",
        "மற்றவர்களுடன் ஒப்பிட “Other vendors” கிளிக் செய்யுங்கள்.",
        "Vendor, quantity நிரப்பிய PO form திறக்க “Raise PO” கிளிக் செய்யுங்கள்.",
        "Vendor-இடம் rate-ஐ confirm செய்து, வழக்கம் போல PO-ஐ Save செய்யுங்கள்."
      ],
      "tips": [
        "எதுவும் தானாக வாங்கப்படாது. நீங்கள் Save செய்யும் போது மட்டுமே PO உருவாகும்."
      ]
    },
    "advisor-multi-po": {
      "title": "பல item-களை ஒரு Vendor-க்கு ஒரு PO-வில் order செய்யுங்கள்",
      "summary": "குறையும் item-களை, அல்லது ஒரு முழு Customer Order-ஐ tick செய்து, ஒவ்வொன்றுக்கும் Vendor-ஐ தேர்ந்தெடுத்து, ஒவ்வொரு Vendor-க்கும் ஒரு PO போடுங்கள்.",
      "steps": [
        "ஒரு Customer Order-ன் குறையும் item-கள் எல்லாவற்றையும் தேர்ந்தெடுக்க அந்த Order-ஐ tick செய்யுங்கள், அல்லது “Select all” tick செய்யுங்கள்.",
        "அல்லது item-களை ஒவ்வொன்றாக tick செய்யுங்கள்.",
        "ஒவ்வொரு item-க்கும் Vendor-ஐ தேர்ந்தெடுங்கள். Suggest செய்த Vendor ஏற்கனவே தேர்ந்தெடுக்கப்பட்டிருக்கும்.",
        "ஒரு Vendor-க்கான “Raise PO” கிளிக் செய்யுங்கள். அந்த Vendor-ன் item-கள் எல்லாம் நிரப்பிய ஒரு PO form திறக்கும்.",
        "Rate-களை check செய்து PO-ஐ Save செய்யுங்கள். பிறகு அடுத்த Vendor-க்கும் அப்படியே செய்யுங்கள்."
      ],
      "tips": [
        "இன்னும் Vendor இல்லாத item-களுக்கு, Vendor-ஐ நீங்களே தேர்ந்தெடுக்கும் PO form திறக்கும்.",
        "ஒரு PO-வின் item-கள் எல்லாம் ஒரே Customer Order-க்கு குறைந்தால் மட்டுமே அந்த PO அந்த Order-உடன் link ஆகும்."
      ]
    },
    "advisor-link-lines": {
      "title": "Free text-ஆக type செய்த Order lines-ஐ link செய்யுங்கள்",
      "summary": "Item தேர்ந்தெடுக்காமல் type செய்த Order lines கணக்கில் வராது. ஒவ்வொன்றையும் ஒரு item-உடன் link செய்யுங்கள், அல்லது Service line என்று mark செய்யுங்கள்.",
      "steps": [
        "இந்த Order lines இன்னும் item-உடன் link ஆகவில்லை, அதனால் “What to buy” அவற்றை கணக்கிட முடியாது.",
        "Item code அல்லது பெயரை type செய்து, list-இலிருந்து தேர்ந்தெடுத்து “Link” click செய்யுங்கள்.",
        "Installation, testing அல்லது transport என்றால் “Service, nothing to buy” click செய்யுங்கள்.",
        "Order acceptance-க்காக காத்திருக்கும் புதிய Order-கள் இங்கே தெரியும். Sales அனுப்பியதும் கணக்கில் வரும்."
      ],
      "tips": [
        "Description ஒரு item பெயருடன் சரியாக பொருந்தினால், Order save செய்யும் போதே தானாக link ஆகும்."
      ]
    },
    "advisor-coming-up": {
      "title": "இன்னும் win ஆகாத quote-களுக்கான Stock-ஐ check செய்யுங்கள்",
      "summary": "Open quote-கள் Order-ஆக மாறினால் கூடுதலாக என்ன தேவைப்படும் என்று பாருங்கள்.",
      "steps": [
        "“Coming up” திறங்கள்.",
        "Quote-கள் win ஆனால் தேவைப்படும் கூடுதல் quantity ஒவ்வொரு item-லும் தெரியும்.",
        "இவை தான் அந்த item தேவைப்படும் quote-கள்."
      ],
      "tips": [
        "Quote-கள் Order-ஆக மாறும் வரை “Short now”-ல் கணக்கில் வராது."
      ]
    },
    "advisor-next-months": {
      "title": "அடுத்த 3 மாதத்துக்கான Stock-ஐ plan செய்யுங்கள்",
      "summary": "ஒவ்வொரு item-ஐயும் வழக்கமாக எவ்வளவு பயன்படுத்துகிறீர்கள், எவ்வளவு வைத்திருக்கலாம் என்று பாருங்கள்.",
      "steps": [
        "“Next 3 months” திறங்கள்.",
        "ஒவ்வொரு மாதமும் எவ்வளவு பயன்படுத்துகிறீர்கள் என்ற வரிசையில் item-கள் list ஆகும்.",
        "அடுத்த 3 மாதத்துக்கு இவ்வளவு வைத்திருக்கலாம்."
      ],
      "tips": [
        "கடந்த 6 மாதத்தில் Delivery-களும் Project-களுக்கு issue செய்ததும் வைத்து பயன்பாடு கணக்கிடப்படுகிறது. இது ஒரு guide மட்டும், reorder level அல்ல."
      ]
    },
    "advisor-item-compare": {
      "title": "ஒரு item-க்கு Vendor-களை ஒப்பிடுங்கள்",
      "summary": "Call செய்வதற்கு முன், ஒரு item-ன் ஒவ்வொரு Vendor-க்கும் விலை, நேரத்துக்கு Delivery, lead time பாருங்கள்.",
      "steps": [
        "Vendor-கள் 100-க்கு score வைத்து வரிசைப்படுத்தப்படுவார்கள்.",
        "வருடம் முழுவதும் வாங்கும் விலை எப்படி மாறியது என்று check செய்யுங்கள்.",
        "எவ்வளவு பயன்படுத்துகிறீர்கள், எவ்வளவு வைத்திருக்கலாம் என்று பாருங்கள்.",
        "Suggest செய்த Vendor-இடம் order செய்ய “Raise PO” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Score-ல் விலைக்கு தான் அதிக முக்கியத்துவம், அடுத்து நேரத்துக்கு Delivery, அடுத்து எவ்வளவு அடிக்கடி, எவ்வளவு சமீபத்தில் வாங்கினீர்கள் என்பது."
      ]
    }
  }
};
