import type { HelpTranslations } from "../i18n";

/** Tamil help text for screens/v3-tally.ts (same routes and topic ids). Maintainer: Sirah Digital. */
export const taTally: HelpTranslations = {
  "screens": {
    "/integrations/tally": {
      "title": "Tally sync",
      "intro": "உங்கள் Tally கணக்குகளை CRM-உடன் ஒத்து வைக்கும், அதனால் எதையும் இரண்டு முறை டைப் செய்ய வேண்டாம். தினமும் காலையிலும், “Sync now” அழுத்தும் போதெல்லாம் ஓடும்."
    }
  },
  "topics": {
    "tally-connect": {
      "title": "உங்கள் Tally-ஐ connect செய்யுங்கள்",
      "summary": "Tally address, company, Ledger பெயர்களை டைப் செய்து, connection-ஐ test செய்யுங்கள்.",
      "steps": [
        "இந்த guide-ஐ உங்கள் IT நபரிடம் கொடுங்கள். Tally server-ஐ பாதுகாப்பாக on செய்வது எப்படி என்று இதில் இருக்கும்.",
        "Tally-ஐ அணுக முடிந்ததும், Settings-ல் “Live” தேர்ந்தெடுங்கள்.",
        "உங்கள் IT நபர் கொடுத்த Tally address-ஐ டைப் செய்யுங்கள்.",
        "ஒவ்வொரு Ledger பெயரையும் Tally-ல் இருப்பது போலவே சரியாக டைப் செய்யுங்கள்.",
        "Settings-ஐ Save செய்யுங்கள்.",
        "“Test connection” அழுத்துங்கள். அது உங்கள் company-ஐ காட்ட வேண்டும்."
      ],
      "tips": [
        "Demo mode ஒரு practice Tally-ஐ பயன்படுத்தும். அதனால் உங்கள் கணக்குகளைத் தொடாமல் எல்லாவற்றையும் முயற்சி செய்யலாம்."
      ]
    },
    "tally-sync-now": {
      "title": "Sync now",
      "summary": "புதிய documents-ஐ Tally-க்கு அனுப்பி, Tally-ல் போட்ட Receipt-களை திரும்ப கொண்டு வாருங்கள்.",
      "steps": [
        "Sync on-ஆக இருக்கிறதா என்று check செய்து, கடைசி run எப்படி போனது என்று பாருங்கள்.",
        "“Sync now” அழுத்துங்கள். புதிய அல்லது மாற்றிய record-கள் மட்டும் அனுப்பப்படும்.",
        "எத்தனை record-கள் Tally-க்கு போனது, எத்தனை Receipt-கள் திரும்ப வந்தது என்று பாருங்கள்."
      ],
      "tips": [
        "தினசரி sync காலை 8:00 AM-க்கு தானாக ஓடும்.",
        "Tally-ல் இருந்து வரும் Receipt-ன் bill reference அல்லது narration-ல் Invoice number இருந்தால், அந்த Invoice paid என்று mark ஆகும்."
      ]
    },
    "tally-fix-error": {
      "title": "Run history-ஐ படித்து error-ஐ சரி செய்யுங்கள்",
      "summary": "Tally ஏற்காத record-ஐ கண்டுபிடித்து, CRM-ல் சரி செய்து, மீண்டும் sync செய்யுங்கள்.",
      "steps": [
        "ஒவ்வொரு run-ம் என்ன அனுப்பப்பட்டது, என்ன திரும்ப வந்தது, எத்தனை error என்று காட்டும்.",
        "“Partial” அல்லது “Error” என்று mark ஆன run-ஐ கண்டுபிடியுங்கள்.",
        "List-ஐ திறந்து, சரி செய்ய record பெயரை கிளிக் செய்யுங்கள், உதாரணமாக விடுபட்ட GSTIN-ஐ சேருங்கள்.",
        "“Customer name differs from Tally” பட்டியல், CRM customer Tally party-யுடன் பொருந்தாத invoice-களையும், duplicate ஆக இருக்கக்கூடிய customer-களையும் காட்டும். “Vendor name differs from Tally”, “Possible duplicate vendors” பட்டியல்கள் இதையே vendor-களுக்கும் அவர்களுடைய purchase bill-களுக்கும் காட்டும். Customer அல்லது vendor-ஐ திறந்து, அதன் பெயர் அல்லது GSTIN-ஐ Tally-யுடன் பொருந்துமாறு சரி செய்யுங்கள். Sync தானாக எதையும் மாற்றாது.",
        "மீண்டும் sync செய்யுங்கள். சரி செய்த record அனுப்பப்படும், மற்றவை skip ஆகும்."
      ],
      "tips": [
        "ஒரு தவறான record மற்ற run-ஐ ஒருபோதும் நிறுத்தாது.",
        "Notes உங்கள் கவனத்துக்கு மட்டும், அவை error அல்ல."
      ]
    },
    "tally-reconcile": {
      "title": "Reconciliation-ஐ check செய்யுங்கள்",
      "summary": "ஒவ்வொரு Customer-ன் CRM Outstanding-ஐ Tally balance-உடன் ஒப்பிடுங்கள்.",
      "steps": [
        "“Balance differences” எத்தனை Customer-கள் ஒத்துப் போகவில்லை என்று காட்டும்.",
        "“Differs” என்று mark ஆன row-கள் மேலே இருக்கும். Customer-ஐ திறந்து அவருடைய Invoice-களையும் Receipt-களையும் பாருங்கள்."
      ],
      "tips": [
        "பொதுவான காரணங்கள்: ஒரு system-ல் மட்டும் போட்ட Receipt, Tally-ல் உள்ள opening balance, அல்லது sync start தேதிக்கு முன் தேதியிட்ட sale."
      ]
    },
    "tally-connector-controls": {
      "title": "Tally PC-ஐ CRM-ல் இருந்தே சரி செய்யுங்கள்",
      "summary": "Tally PC-க்கு போகாமலே check செய்யலாம், Tally-ஐ start செய்யலாம், connector-ஐ restart அல்லது update செய்யலாம்.",
      "steps": [
        "Tally PC online-ஆ, Tally பதில் தருகிறதா, எந்த company திறந்திருக்கிறது என்று “Connector controls” காட்டும்.",
        "“Check now” அழுத்துங்கள். PC Tally-ஐ test செய்து சில விநாடிகளில் பதில் அனுப்பும்.",
        "Tally மூடியிருக்கிறதா? PC-ல் திறக்க “Start Tally” அழுத்துங்கள்.",
        "“Restart connector” connector-ஐ மூடும்; Windows ஒரு நிமிடத்துக்குள் மீண்டும் start செய்யும்.",
        "“Update connector” புதிய version-ஐ PC-ல் போடும். அது தானாகவும் update ஆகும்."
      ],
      "tips": [
        "“Switch to read-only” அல்லது “Switch to 2-way” Settings-ல் உள்ள Sync direction-ஐ PC-க்கு அனுப்பும். புதிய file தேவையில்லை.",
        "Tally பதில் தருவது நின்றால் connector தானாக Tally-ஐ start செய்யும், 10 நிமிடத்துக்கு ஒரு முறைக்கு மேல் இல்லை.",
        "ஒவ்வொரு button அழுத்தலும் audit log-ல் பதிவாகும்."
      ]
    },
    "tally-connector-repair": {
      "title": "Tally PC offline-ஆகவே இருந்தால்",
      "summary": "Connector தானாக திரும்ப வரவில்லை என்றால் repair file-ஐ பயன்படுத்துங்கள்.",
      "steps": [
        "முதலில் Tally PC on-ஆக, Windows-ல் login ஆகி, internet-உடன் இருக்கிறதா என்று பாருங்கள்.",
        "5 நிமிடம் கழித்தும் offline-ஆ? Repair file-ஐ download செய்யுங்கள்.",
        "Tally PC-ல் அந்த file-ஐ right-click செய்து “Run with PowerShell” தேர்ந்தெடுங்கள். அதே key-உடன் connector மீண்டும் install ஆகும்."
      ],
      "tips": [
        "Office நேரத்தில் Tally PC 10 நிமிடம் offline-ஆக இருந்தால் admin-க்கும் accounts team-க்கும் alert வரும். PC திரும்ப வந்ததும் அது தானாக clear ஆகும்.",
        "Office நேரமும் நிமிடங்களும் Agents page-ல் “Tally PC watch”-ல் அமைக்கலாம்."
      ]
    }
  }
};
