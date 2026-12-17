import type { HelpTranslations } from "../i18n";

/** Tamil help text for screens/v3-reminders-security.ts (same routes and topic ids). Maintainer: Sirah Digital. */
export const taRemindersSecurity: HelpTranslations = {
  "screens": {
    "/refills/reminders": {
      "title": "Refill reminder history",
      "intro": "Refill அல்லது pressure test தேதி வருவதற்கு முன் Customer-களுக்கு அனுப்பிய ஒவ்வொரு reminder Email-ம், தேதி தாண்டிய ஒவ்வொரு overdue notice-ம் இங்கே இருக்கும்."
    },
    "/security": {
      "title": "Security checks",
      "intro": "தினமும் காலையில் ஒரு check ஓடும். ஏதாவது தவறாக தெரிந்தால், Sirah Digital-க்கும் உங்கள் team-க்கும் Email போகும். அதனால் எல்லோரும் ஒரே விஷயத்தைப் பார்ப்பீர்கள்."
    }
  },
  "topics": {
    "refill-reminders-history": {
      "title": "எந்த reminder-கள் Customer-களுக்கு போனது என்று பாருங்கள்",
      "summary": "ஒவ்வொரு Customer-க்கும் எப்போது reminder போனது, Email அனுப்பப்பட்டதா என்று check செய்யுங்கள்.",
      "steps": [
        "ஒவ்வொரு row-ம் ஒரு reminder: எப்போது போனது, due தேதிக்கு எத்தனை நாள் முன், Email result என்ன.",
        "அந்த வகை மட்டும் பார்க்க “Refill” அல்லது “Pressure test” கிளிக் செய்யுங்கள்.",
        "ஒரு Customer-ஐ தேர்ந்தெடுத்தால் அவருடைய reminder-கள் மட்டும் தெரியும்.",
        "“Not emailed” என்றால் Customer-க்கு Email address இல்லை, அல்லது automatic reminder off-ஆக இருக்கிறது. அவருக்கு Phone செய்யுங்கள்."
      ],
      "tips": [
        "“Saved, not sent” என்றால் Email அனுப்பும் வசதி இன்னும் set up செய்யப்படவில்லை. அந்த Email “Emails” screen-ல் சேமிக்கப்பட்டிருக்கும்.",
        "ஒரு Refill-ஐ பதிவு செய்தால் due தேதி முன்னே நகரும். அதனால் அடுத்த due தேதிக்கு reminder-கள் மீண்டும் தொடங்கும்."
      ]
    },
    "refill-reminders-customer": {
      "title": "ஒரு Customer-க்கு போன reminder-களை check செய்யுங்கள்",
      "summary": "ஒரு Customer-க்கான refill tracker-ஐ திறந்தால், list-க்கு கீழே அவருடைய reminder Email-கள் தெரியும்.",
      "steps": [
        "Refill tracker Filter-களில் Customer-ஐ தேர்ந்தெடுங்கள்.",
        "இந்த Customer-க்கு அனுப்பிய reminder-கள் அவருடைய extinguisher-களுக்கு கீழே list ஆகும்.",
        "எல்லோருக்குமான முழு history பார்க்க “Reminders sent” கிளிக் செய்யுங்கள்."
      ]
    },
    "refill-reminders-change-days": {
      "title": "Reminder எப்போது அனுப்ப வேண்டும் என்று மாற்றுங்கள்",
      "summary": "எத்தனை reminder போக வேண்டும், due தேதிக்கு எத்தனை நாள் முன் என்று நீங்களே set செய்யலாம். Sirah Digital-ஐ கூப்பிட தேவையில்லை.",
      "steps": [
        "Automation Settings திறக்க “Reminder days” கிளிக் செய்யுங்கள்.",
        "“Refill and HPT Reminder Agent” card-ஐ கண்டுபிடியுங்கள்.",
        "ஒவ்வொரு reminder-க்கும் due தேதிக்கு எத்தனை நாள் முன் என்று டைப் செய்யுங்கள், உதாரணமாக 45, 30, 15, 2. ஒன்றை off செய்ய 0 போடுங்கள்.",
        "Customer-க்கு Email அனுப்ப வேண்டுமா, Refill expire ஆனால் Owner-க்கு சொல்ல வேண்டுமா என்று தேர்ந்தெடுங்கள்.",
        "“Save settings” கிளிக் செய்யுங்கள். அடுத்த நாள் காலை run புதிய நாட்களை பயன்படுத்தும்."
      ],
      "tips": [
        "தாமதமாக சேர்க்கப்பட்ட Customer-க்கு கடைசி reminder மட்டுமே போகும், ஒரே நேரத்தில் பல reminder போகாது."
      ]
    },
    "security-read-results": {
      "title": "இன்றைய security check-ஐ படியுங்கள்",
      "summary": "கடைசி result, எதை கவனிக்க வேண்டும், அதற்கு என்ன செய்ய வேண்டும் என்று பாருங்கள்.",
      "steps": [
        "Tile-கள் கடைசி result-ஐயும், எத்தனை விஷயங்களை கவனிக்க வேண்டும் என்பதையும் காட்டும்.",
        "Urgent மற்றும் check item-கள் முதலில் வரும். ஒவ்வொன்றிலும் என்ன செய்ய வேண்டும் என்று இருக்கும்.",
        "பழைய check-கள் நாளுக்கு நாள் என்ன மாறியது என்று காட்டும்."
      ],
      "tips": [
        "ஒவ்வொரு பிரச்சனையும் Admin-க்கு “Alerts”-லும் வரும். அடுத்த check-ல் சரியாகிவிட்டது என்று தெரிந்தால் அது தானாகவே போய்விடும்."
      ]
    },
    "security-set-recipients": {
      "title": "Security Email யாருக்கு போக வேண்டும் என்று தேர்ந்தெடுங்கள்",
      "summary": "தினசரி Report பெற வேண்டிய Email address-களை சேருங்கள்.",
      "steps": [
        "Report யாருக்கு போகும் என்பது இங்கே set செய்யப்படும்.",
        "Email address-களை comma போட்டு பிரித்து டைப் செய்யுங்கள்.",
        "“Save recipients” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "யாரையும் சேர்க்கவில்லை என்றால், Settings-ல் உள்ள company Email-க்கு Report போகும்."
      ]
    },
    "security-run-now": {
      "title": "Security check-ஐ இப்போதே ஓட்டுங்கள்",
      "summary": "உதாரணமாக ஏதாவது சரி செய்த பிறகு, check-ஐ உடனே ஓட்டுங்கள்.",
      "steps": [
        "“Run check now” கிளிக் செய்யுங்கள்.",
        "Check முடிந்ததும் findings update ஆகும்."
      ],
      "tips": [
        "ஒரே result ஒரு நாளுக்கு ஒரு முறை மட்டுமே Email ஆகும். அதனால் மீண்டும் ஓட்டினாலும் repeat Email போகாது."
      ]
    }
  }
};
