import type { HelpTranslations } from "../i18n";

/** Tamil help text for screens/v3-leads.ts (same routes and topic ids). Maintainer: Sirah Digital. */
export const taLeads: HelpTranslations = {
  "screens": {
    "/leads": {
      "title": "Leads",
      "intro": "முதல் call முதல் Project முடியும் வரை ஒவ்வொரு enquiry-யும் இங்கே: நேரில் வருபவர்கள், Phone call, Google, referral, Chennai branch, cold call."
    },
    "/leads/new": {
      "title": "New lead",
      "intro": "Counter-லோ Phone-லோ வேகமாக நிரப்பும் form. Introduction அல்லது Enquiry, இது யாருடைய Lead (Lead of) என்று தேர்ந்தெடுத்த பின், தொடங்க பெயரும் ஒரு Phone number-ம் போதும்."
    },
    "/leads/[id]": {
      "title": "Lead",
      "intro": "ஒரு enquiry: Customer-ல் இருந்து Quotation, Project, Payment வரை அதன் பயணம், பதிவு செய்த ஒவ்வொரு call, அடுத்த Follow-up."
    }
  },
  "topics": {
    "leads-find": {
      "title": "ஒரு Lead-ஐ கண்டுபிடித்து pipeline-ஐ பாருங்கள்",
      "summary": "Status வைத்து Filter செய்யுங்கள், பெயர் அல்லது Phone வைத்து Search செய்யுங்கள், ஒவ்வொரு stage-லும் value பார்க்க pipeline-க்கு மாறுங்கள்.",
      "steps": [
        "இந்த வாரம் வந்த புதிய Lead-கள், இன்று செய்ய வேண்டிய call-கள், உங்கள் conversion rate பாருங்கள்.",
        "அந்த Lead-கள் மட்டும் பார்க்க ஒரு Status-ஐ கிளிக் செய்யுங்கள், உதாரணமாக “New”.",
        "பெயர், company, Phone அல்லது ஊர் வைத்து Search செய்யுங்கள்.",
        "ஒவ்வொரு stage-ம் அதன் count, value உடன் பார்க்க “Pipeline” கிளிக் செய்யுங்கள்.",
        "ஒவ்வொரு column-ம் ஒரு stage. சிவப்பு card-களுக்கு Follow-up தாமதமாகிவிட்டது.",
        "எந்த source அதிக win business கொண்டு வருகிறது என்று பாருங்கள்."
      ]
    },
    "leads-calls-today": {
      "title": "இன்று எந்த Lead-களுக்கு call செய்ய வேண்டும் என்று பாருங்கள்",
      "summary": "இன்று Follow-up வர வேண்டிய அல்லது ஏற்கனவே தாமதமான ஒவ்வொரு Lead-ஐயும் ஒரே Filter காட்டும்.",
      "steps": [
        "“Follow-ups due today” கிளிக் செய்யுங்கள்.",
        "தாமதமான Follow-up-கள் எத்தனை நாள் என்ற எண்ணுடன் சிவப்பில் தெரியும்.",
        "Call செய்து என்ன நடந்தது என்று பதிவு செய்ய ஒரு Lead-ஐ திறங்கள்."
      ],
      "tips": [
        "“Lead Follow-up Agent” ஒவ்வொரு due Lead-க்கும் உங்களுக்கு ஒரு alert அனுப்பும்."
      ]
    },
    "leads-capture-walk-in": {
      "title": "நேரில் வந்த enquiry-யை பதிவு செய்யுங்கள்",
      "summary": "Customer பெயர், Phone, அவருக்கு என்ன தேவை என்பதை ஒரு நிமிடத்துக்குள் Save செய்யுங்கள்.",
      "steps": [
        "“New lead” கிளிக் செய்யுங்கள்.",
        "“Enquiry” கிளிக் செய்யுங்கள்: Customer நேரில் வந்தார், அதாவது அவர் முதலில் நம்மை அணுகினார். நாம் முதலில் அவரை அணுகியிருந்தால் “Introduction” தேர்ந்தெடுங்கள்.",
        "“Lead of”-இல் இது யாருடைய Lead என்று தேர்ந்தெடுங்கள், உதாரணமாக நீங்களே.",
        "Customer பெயரை டைப் செய்யுங்கள்.",
        "Phone number டைப் செய்யுங்கள். அது ஏற்கனவே உள்ள Customer அல்லது open Lead-உடன் ஒத்துப் போனால் எச்சரிக்கை வரும்.",
        "“Walk-in” ஏற்கனவே தேர்ந்தெடுக்கப்பட்டிருக்கும். அவர் Phone செய்தாரா அல்லது Google-ல் கண்டுபிடித்தாரா என்றால் அதை மாற்றுங்கள்.",
        "Product, service அல்லது Project தேர்ந்தெடுங்கள்.",
        "அவருக்கு என்ன தேவை என்று எழுதுங்கள்.",
        "“Save lead” கிளிக் செய்யுங்கள். Follow-up நாளைக்கு set ஆகும்."
      ],
      "tips": [
        "Phone ஏற்கனவே உள்ள Customer-உடன் ஒத்துப் போனால், “Link” கிளிக் செய்யுங்கள். அப்போது Lead அவருடைய history-யில் சேரும்."
      ]
    },
    "leads-capture-branch": {
      "title": "Chennai branch-ல் இருந்து வந்த call back request-ஐ பதிவு செய்யுங்கள்",
      "summary": "ஒரு client call செய்தார் என்று branch சொன்னால், அதை Follow-up தேதியுடன் branch enquiry-ஆக பதிவு செய்யுங்கள்.",
      "steps": [
        "“Enquiry” கிளிக் செய்யுங்கள்: Client தான் branch-இடம் திரும்ப call செய்யச் சொன்னார்.",
        "“Lead of”-இல் இது யாருடைய Lead என்று தேர்ந்தெடுங்கள்.",
        "“Branch enquiry” தேர்ந்தெடுக்கப்பட்டு Chennai நிரப்பப்பட்டிருக்கும்.",
        "Client பெயரை டைப் செய்யுங்கள்.",
        "திரும்ப call செய்ய வேண்டிய number-ஐ டைப் செய்யுங்கள்.",
        "எப்போது திரும்ப call செய்ய வேண்டும் என்று set செய்யுங்கள்.",
        "“Save lead” கிளிக் செய்யுங்கள்."
      ]
    },
    "leads-log-call": {
      "title": "ஒரு call-ஐ பதிவு செய்து அடுத்த Follow-up-ஐ set செய்யுங்கள்",
      "summary": "Customer என்ன சொன்னார் என்று எழுதி அடுத்த தேதியை தேர்ந்தெடுங்கள். புதிய Lead “Contacted” ஆக மாறும்.",
      "steps": [
        "“Log a call” கிளிக் செய்யுங்கள்.",
        "எப்படி தொடர்பு கொண்டீர்கள் என்று தேர்ந்தெடுங்கள்: call, WhatsApp, visit அல்லது Email.",
        "Outcome-ஐ தேர்ந்தெடுங்கள், உதாரணமாக “Asked to call back”.",
        "அவர் என்ன சொன்னார் என்று எழுதுங்கள்.",
        "அடுத்த Follow-up தேதியை தேர்ந்தெடுங்கள்.",
        "“Save activity” கிளிக் செய்யுங்கள். அது activity list-ல் தெரியும்."
      ]
    },
    "leads-create-quotation": {
      "title": "ஒரு Lead-ஐ Quotation-ஆக மாற்றுங்கள்",
      "summary": "ஒரே கிளிக்கில், தேவைப்பட்டால் Customer உருவாகும், இந்த Lead-க்கு புதிய Quotation திறக்கும்.",
      "steps": [
        "என்ன முடிந்தது, அடுத்த step என்ன என்று journey காட்டும்.",
        "“Create quotation” கிளிக் செய்யுங்கள்.",
        "Customer ஏற்கனவே தேர்ந்தெடுக்கப்பட்டிருப்பார்.",
        "Standard BOQ-ஐ தேர்ந்தெடுத்து, quantity-களை டைப் செய்யுங்கள்.",
        "Quotation-ஐ Save செய்யுங்கள். Lead “Quoted”-க்கு மாறும், அதன் பிறகு Quotation-ஐ பின்பற்றும்."
      ],
      "tips": [
        "Quotation sent, in negotiation, won அல்லது lost என்று mark செய்யப்பட்டால், Lead தானாகவே அதைப் பின்பற்றும்."
      ]
    },
    "leads-mark-lost": {
      "title": "ஒரு Lead-ஐ lost என்று mark செய்யுங்கள்",
      "summary": "வாங்காத Lead-ஐ காரணத்துடன் close செய்யுங்கள். அப்போது conversion கணக்குகள் சரியாக இருக்கும்.",
      "steps": [
        "Page-ன் கீழே உள்ள “Mark lost” திறங்கள்.",
        "ஏன் என்று எழுதுங்கள், உதாரணமாக குறைந்த விலை Vendor-ஐ தேர்ந்தெடுத்தார்.",
        "“Mark lead lost” கிளிக் செய்யுங்கள். பின்னர் “More”-ல் இருந்து மீண்டும் திறக்கலாம்."
      ]
    },
    "leads-follow-journey": {
      "title": "ஒரு Lead-ஐ Project, Payment வரை பின்தொடருங்கள்",
      "summary": "Quotation, Project, இன்னும் வர வேண்டிய பணம் எல்லாவற்றையும் Lead-ல் இருந்தே பாருங்கள்.",
      "steps": [
        "ஒவ்வொரு step-ம் அதன் record-க்கு link ஆகும்: Customer, Quotation, Project, Payment.",
        "ஒவ்வொரு call, visit, Status மாற்றமும் இங்கே list ஆகும்.",
        "தொடர்பு விவரங்கள், முதலில் சொன்ன தேவை."
      ]
    }
  }
};
