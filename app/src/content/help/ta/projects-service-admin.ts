import type { HelpTranslations } from "../i18n";

/** Tamil help text for screens/projects-service-admin.ts (same routes and topic ids). Maintainer: Sirah Digital. */
export const taProjectsServiceAdmin: HelpTranslations = {
  "screens": {
    "/": {
      "title": "Home",
      "intro": "உங்கள் இன்றைய வேலை ஒரே பார்வையில். Tiles, lists உங்கள் Role-க்கு ஏற்ப மாறும், அதனால் உங்களுக்கான வேலை மட்டும் தெரியும்."
    },
    "/projects": {
      "title": "Projects",
      "intro": "ஒவ்வொரு Project-உம் ஒரு cost centre. Materials, Purchase, Approve ஆன Expense voucher எல்லாம் சேர்ந்து அதன் actual cost ஆகும்."
    },
    "/projects/new": {
      "title": "New project",
      "intro": "Project என்பது materials, Purchase, Site expense-க்கான cost centre. ஒரு முறை நிரப்புங்கள், எல்லோரும் அதில் cost-ஐ book செய்வார்கள்."
    },
    "/projects/[id]": {
      "title": "Project costing sheet",
      "intro": "ஒரு Project பற்றிய எல்லாமே: budget vs spend, materials, Expense, billing, Order, முழு history."
    },
    "/projects/[id]/edit": {
      "title": "Edit project",
      "intro": "Project விவரங்கள், Status, தேதிகள் அல்லது Site Engineer-ஐ மாற்றுங்கள்."
    },
    "/projects/[id]/history": {
      "title": "Project history",
      "intro": "நீங்கள் போட்ட Filter-களுடன், Project history-யின் Print செய்யக்கூடிய copy."
    },
    "/expenses": {
      "title": "Expenses",
      "intro": "Site Expense voucher-கள். Engineer-கள் அதே நாளில் enter செய்வார்கள்; Accounts அல்லது Owner அவற்றை Approve செய்து Project cost-இல் சேர்ப்பார்கள்."
    },
    "/expenses/new": {
      "title": "New expense voucher",
      "intro": "Site expense-ஐ அதே நாளில் enter செய்யுங்கள். Approve ஆனதும், தொகை நேராக Project cost-இல் சேரும்."
    },
    "/expenses/[id]": {
      "title": "Expense voucher",
      "intro": "ஒரு Voucher: என்ன செலவு, எந்த Project-களுக்கு charge ஆனது, யார் review செய்தார்கள்."
    },
    "/amc": {
      "title": "AMC contracts",
      "intro": "Annual maintenance contract-கள், அவற்றின் planned visit-கள், renewal-கள். Breakdown call-கள் Service calls-இல் இருக்கும்."
    },
    "/amc/new": {
      "title": "New AMC contract",
      "intro": "Maintenance contract-ஐ set up செய்யுங்கள். Preventive visit-கள் contract காலம் முழுவதும் சமமாக தானாக பிரிக்கப்படும்."
    },
    "/amc/[id]": {
      "title": "AMC contract",
      "intro": "ஒரு contract: அதன் visit schedule, breakdown call-கள், billing, renewal."
    },
    "/amc/[id]/visits/[visitId]": {
      "title": "AMC visit",
      "intro": "ஒரு preventive visit. Site-இல் உங்கள் Phone-இல் checklist-ஐ நிரப்புங்கள், உங்கள் findings-ஐ எழுதுங்கள், Customer-இடம் sign-off வாங்குங்கள்."
    },
    "/amc/[id]/print": {
      "title": "AMC contract print",
      "intro": "Systems, scope, terms உடன் contract-இன் Print செய்யக்கூடிய copy."
    },
    "/amc/[id]/visits/[visitId]/print": {
      "title": "AMC visit report print",
      "intro": "Checklist results, findings, sign-off உடன் Print செய்யக்கூடிய visit report."
    },
    "/amc/[id]/edit": {
      "title": "Edit AMC contract",
      "intro": "Save செய்த contract-இன் எந்த விவரத்தையும் மாற்றுங்கள். Customer மட்டும் அப்படியே இருக்கும்."
    },
    "/amc/[id]/extinguishers/import": {
      "title": "Import extinguisher list",
      "intro": "Customer-இன் fire extinguisher list-ஐ Excel அல்லது CSV-இல் இருந்து ஏற்றுங்கள். அவர்களின் சொந்த monthly report sheet-களும் அப்படியே வேலை செய்யும்."
    },
    "/amc/[id]/visits/[visitId]/extinguishers": {
      "title": "Extinguisher checks",
      "intro": "Monthly visit-இல் ஒவ்வொரு extinguisher-ஐயும் site வாரியாக உங்கள் Phone-இல் tick செய்யுங்கள்."
    },
    "/amc/[id]/visits/[visitId]/extinguishers/print": {
      "title": "Fire extinguishers monthly report",
      "intro": "Customer-இன் monthly report format: ஒவ்வொரு site-க்கும் ஒரு page, service தேதிகள், remarks உடன்."
    },
    "/amc/[id]/extinguishers/master": {
      "title": "Fire extinguisher master list",
      "intro": "நம்முடைய master list format: contract-இல் உள்ள ஒவ்வொரு extinguisher-உம் type, capacity, location, refill தேதிகளுடன்."
    },
    "/amc/[id]/hydrant-sheet": {
      "title": "Check sheet for hydrant",
      "intro": "ஒவ்வொரு வாரத்துக்கும் tick box, மூன்று signature box-களுடன் மாதாந்திர hydrant check sheet."
    },
    "/service-calls": {
      "title": "Service calls",
      "intro": "Breakdown, complaint call-கள் எல்லாம் ஒரே board-இல். ஒவ்வொரு call-க்கும் Customer-இன் AMC-படி response deadline உண்டு, AMC இல்லையென்றால் 48 மணி நேரம்."
    },
    "/service-calls/new": {
      "title": "Log a service call",
      "intro": "Breakdown அல்லது complaint-ஐ பதிவு செய்யுங்கள். Response deadline Customer-இன் AMC-படி set ஆகும், AMC இல்லையென்றால் 48 மணி நேரம்."
    },
    "/service-calls/[id]": {
      "title": "Service call",
      "intro": "ஒரு breakdown call: பிரச்சனை என்ன, யார் பார்க்கிறார்கள், response deadline, என்ன வேலை செய்யப்பட்டது."
    },
    "/refills": {
      "title": "Refill tracker",
      "intro": "ஒவ்வொரு Customer extinguisher-உம் அதன் அடுத்த Refill தேதியுடன். Refill-ஐ பதிவு செய்தால் அடுத்த due தேதி தானாக முன்னே நகரும்."
    },
    "/refills/new": {
      "title": "Add extinguishers",
      "intro": "Customer-இன் extinguisher-களை சேருங்கள். கடைசி Refill அல்லது install தேதியுடன் interval-ஐ கூட்டினால் அடுத்த Refill due தேதி."
    },
    "/refills/[id]": {
      "title": "Extinguisher",
      "intro": "ஒரு extinguisher அல்லது group: அதன் Refill schedule, service history, விவரங்கள்."
    },
    "/training-reports": {
      "title": "Training reports",
      "intro": "Customer-களுக்கு நடத்திய Fire fighting training, Mock drill. ஒவ்வொரு Report-ம் Letterhead-ல் Attendees list உடன் Print ஆகும்."
    },
    "/training-reports/new": {
      "title": "New training report",
      "intro": "Customer, தேதி, Trainer, Attendees நிரப்புங்கள். Report text வழக்கமான Standard text-ல் இருந்து தொடங்கும்."
    },
    "/training-reports/[id]": {
      "title": "Training report",
      "intro": "ஒரு Training report: அதன் விவரங்கள், Report text, Attendees list."
    },
    "/training-reports/[id]/edit": {
      "title": "Edit training report",
      "intro": "விவரங்கள், Report text அல்லது Attendees-ஐ மாற்றுங்கள்."
    },
    "/training-reports/[id]/print": {
      "title": "Print training report",
      "intro": "Letterhead-ல் Fire Fighting Training Report, Print செய்ய அல்லது PDF-ஆக Save செய்ய தயார்."
    },
    "/alerts": {
      "title": "Alerts",
      "intro": "Automation agents உங்களுக்காக கண்டுபிடித்தவை: தாமதமான Follow-up-கள், Delivery-கள், Refill-கள், visit-கள் மற்றும் பல."
    },
    "/agents": {
      "title": "Automation agents",
      "intro": "தினமும் காலை 8 AM-க்கு ஓடும் rule-based check-கள், என்ன செய்ய வேண்டும் என்று சரியான நபருக்கு சொல்லும். இவை எந்த AI credits-உம் பயன்படுத்தாது."
    },
    "/settings": {
      "title": "Settings",
      "intro": "Company விவரங்கள், pricing rules, quote Approval rule. Owner, Admin மட்டும்."
    },
    "/settings/users": {
      "title": "Users",
      "intro": "Sign in செய்யக்கூடிய staff, அவர்களின் Role-கள், Password-கள்."
    },
    "/settings/system": {
      "title": "System",
      "intro": "Email, database, காலை agents set up ஆகியிருக்கிறதா, எவ்வளவு data சேமிக்கப்பட்டுள்ளது, scan மற்றும் photo படிக்கும் key."
    },
    "/settings/audit": {
      "title": "Audit log",
      "intro": "ஒவ்வொரு create, update, Approval, sign-in, யார் எப்போது செய்தார்கள் என்பதுடன். இதை edit செய்ய முடியாது."
    }
  },
  "topics": {
    "training-report-create": {
      "title": "Fire fighting training-ஐ Report ஆக பதிவு செய்ய",
      "summary": "யாருக்கு Training நடந்தது, Report text, Attendees பதிவு செய்யுங்கள்.",
      "steps": [
        "New training report click செய்யுங்கள்.",
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "அவர்களின் PO-க்கு எதிராக Training நடந்தால் Customer order-ஐ இணையுங்கள்.",
        "Trainer பெயரை type செய்யுங்கள்.",
        "Report text Standard text-ல் இருந்து தொடங்கும். இந்த Training-க்கு ஏற்ப மாற்றுங்கள்.",
        "Save training report click செய்யுங்கள்."
      ],
      "tips": [
        "Standard text-ஐ Settings, Documents-ல் மாற்றலாம்."
      ]
    },
    "training-report-attendees": {
      "title": "Attendees list சேர்க்க",
      "summary": "ஒவ்வொருவராக type செய்யுங்கள், அல்லது Customer கொடுத்த Excel, CSV list-ஐ Import செய்யுங்கள்.",
      "steps": [
        "Emp No, Name, Department, Plant, Phone columns உள்ள Excel அல்லது CSV file-ஐ தேர்ந்தெடுங்கள்.",
        "Import attendees click செய்யுங்கள். புதிதாக தொடங்க Replace the list tick செய்யுங்கள்.",
        "Rows-ஐ சரிபாருங்கள். எந்த cell-ஐயும் இன்னும் மாற்றலாம்.",
        "List-ல் இல்லாதவருக்கு Add attendee click செய்யுங்கள்."
      ],
      "tips": [
        "Name column மட்டும் போதும். பெயர் இல்லாத Rows சேர்க்கப்படாது."
      ]
    },
    "training-report-print": {
      "title": "Training report Print செய்ய",
      "summary": "Letterhead-ல் உள்ள Print copy-ஐ திறந்து Print அல்லது PDF-ஆக Save செய்யுங்கள்.",
      "steps": [
        "Print report click செய்யுங்கள்.",
        "Report தேதி, Customer உடன் Letterhead-ல் Print ஆகும்.",
        "Trainer, Client representative இங்கே கையொப்பமிடுவார்கள்.",
        "Attendees list அடுத்த பக்கங்களில் தனியாக வரும்."
      ]
    },
    "expenses-charge-target": {
      "title": "Voucher-ஐ Order, AMC அல்லது Service call-க்கு சேர்ப்பது",
      "summary": "Voucher-ன் ஒவ்வொரு பங்கும் ஒரு Project, Order, AMC contract அல்லது Service call-க்கு, அல்லது Office overhead-க்கு போகும்.",
      "steps": [
        "Project, Order, AMC அல்லது Service call-ன் சில எழுத்துகளை டைப் செய்து தேர்வு செய்யுங்கள்.",
        "Project-ன் பகுதியான Order-ல் இருந்து திறந்தீர்களா? செலவு Project-ல் சேரும்.",
        "Voucher-ஐ பிரிக்க “Add another” கிளிக் செய்யுங்கள், அல்லது “Office / general overhead” தேர்வு செய்யுங்கள்."
      ]
    },
    "amc-expenses": {
      "title": "AMC contract-ன் செலவுகளும் லாபமும்",
      "summary": "ஒரு Contract-க்கு ஆன பயணம் மற்றும் Parts செலவு, அதற்கு போட்ட Bill-க்கு எதிராக தெரியும்.",
      "steps": [
        "இந்த Contract-க்கு Voucher போட “Add expense” கிளிக் செய்யுங்கள்.",
        "“Billing” திறங்கள்.",
        "“Profit after expenses”-ல் இந்த Contract-ன் Service calls-ன் Voucher-களும் சேரும்."
      ]
    },
    "service-call-expenses": {
      "title": "Service call-ன் செலவுகள்",
      "summary": "ஒரு Call-க்கு நமக்கு ஆன செலவு, அதற்கு போட்ட Bill-க்கு எதிராக.",
      "steps": [
        "“Add expense” கிளிக் செய்யுங்கள். இந்த Call தேர்வு செய்யப்பட்டு Voucher திறக்கும்.",
        "Approve ஆன Voucher-கள் Cost-ஆக கணக்கில் சேரும்; Pending ஆனவை காட்டப்படும் மட்டும்."
      ]
    },
    "settings-evening-report": {
      "title": "ஒவ்வொரு மாலையும் அன்றைய Report-ஐ Email-ல் பெறுவது",
      "summary": "அன்றைய Owner's report, நீங்கள் தேர்ந்தெடுக்கும் நேரத்தில் Admin-களுக்கு Email-ல் அனுப்பப்படும்.",
      "steps": [
        "\"Email the day's report every evening\" என்பதை டிக் செய்யுங்கள்.",
        "எல்லா Active admin-களுக்கும் அனுப்ப \"Send to\" காலியாக விடுங்கள், அல்லது Email-களை comma போட்டு டைப் செய்யுங்கள்.",
        "நேரத்தைத் தேர்ந்தெடுங்கள். இயல்பாக மாலை 7:30.",
        "\"Save evening report\" தட்டுங்கள்.",
        "Email வருகிறதா என்று பார்க்க \"Send today's report now\" தட்டுங்கள்."
      ],
      "tips": [
        "இதற்கு Server-ன் Email settings தேவை. அவை சேர்க்கப்படும் வரை திரையில் அது சொல்லப்படும், எதுவும் அனுப்பப்படாது.",
        ".local என்று முடியும் முகவரிகள் Demo accounts, அவை தவிர்க்கப்படும்."
      ]
    },
    "home-morning-summary": {
      "title": "உங்கள் காலை summary-ஐ படியுங்கள்",
      "summary": "Sign in செய்த பின் வரும் Pop-up, இன்று உங்களுக்காக காத்திருக்கும் எல்லாவற்றையும் காட்டும்.",
      "steps": [
        "இன்று உங்களுக்கு எத்தனை வேலைகள் இருக்கின்றன என்று படியுங்கள்.",
        "ஒவ்வொரு block-உம் ஒரு வகை வேலையை group செய்யும், உதாரணமாக Delivery-கள்.",
        "அந்த record-ஐ திறக்க எந்த line-ஐயும் tap செய்யுங்கள்.",
        "முழு list-ஐ பார்க்க “View all” tap செய்யுங்கள்.",
        "Summary-ஐ மூட “Start my day” tap செய்யுங்கள்."
      ],
      "tips": [
        "ஒவ்வொரு முறை sign in செய்யும்போதும் summary ஒரு முறை காட்டப்படும்.",
        "சீக்கிரமே மூடிவிட்டீர்களா? அதே items “Needs your attention”-இல் இருக்கும்."
      ]
    },
    "home-todays-focus": {
      "title": "இன்று உங்களுக்கு என்ன வேலை என்று பாருங்கள்",
      "summary": "“Today's focus”, attention list இரண்டும் முதலில் எதை கவனிக்க வேண்டும் என்று காட்டும்.",
      "steps": [
        "இன்று எவ்வளவு busy என்று இந்த line சொல்லும்.",
        "“Today's focus” இப்போது due ஆன வேலைகளை எண்ணும்.",
        "அந்த list-ஐ திறக்க ஒரு tile-ஐ tap செய்யுங்கள்.",
        "“Needs your attention” alert-களை காட்டும், மிக அவசரமானது முதலில்.",
        "எல்லா alert-களையும் பார்த்து clear செய்ய “View alerts” tap செய்யுங்கள்."
      ]
    },
    "home-approve-quotes": {
      "title": "உங்களுக்காக காத்திருக்கும் quote-களை Approve செய்யுங்கள்",
      "summary": "Margin rule-க்கு கீழே உள்ள quote-கள் அனுப்பப்படும் முன் Owner-க்காக காத்திருக்கும்.",
      "steps": [
        "உங்கள் Approval-க்காக காத்திருக்கும் quote-களை இந்த tile எண்ணும்.",
        "காத்திருக்கும் quote-களை திறக்க இதை tap செய்யுங்கள்.",
        "ஒவ்வொரு quote-ஐயும் திறந்து, Approve செய்யுங்கள் அல்லது திருப்பி அனுப்புங்கள்."
      ],
      "tips": [
        "எப்போது Approval தேவை என்பதை Settings-இல் “Pricing defaults”-இல் மாற்றலாம்."
      ]
    },
    "home-money-check": {
      "title": "Sales, profit, வர வேண்டிய பணம் பாருங்கள்",
      "summary": "“Sales”, “Money” tiles இந்த மாத எண்களையும் Customer-கள் தர வேண்டிய பணத்தையும் காட்டும்.",
      "steps": [
        "“Sales” open pipeline-ஐயும் quote செய்த தொகையையும் காட்டும்.",
        "“Profit this month” என்பது இதுவரை sales-இல் இருந்து எல்லா cost-களையும் கழித்தது.",
        "யார் பணம் தர வேண்டும் என்று பார்க்க “Receivables” tap செய்யுங்கள்.",
        "Invoice செய்த sales-ஐ quote செய்த மதிப்புடன் chart ஒப்பிடும்."
      ]
    },
    "home-site-work": {
      "title": "இந்த வார Site வேலைகளை பாருங்கள்",
      "summary": "Engineer-கள் Home-இல் AMC visit-கள், due ஆன Refill-கள், active Project-களை பார்ப்பார்கள்.",
      "steps": [
        "“AMC visits this week” உங்கள் planned visit-களை எண்ணும்.",
        "“Refills due” 10 நாட்களில் due ஆகும் extinguisher-களை காட்டும்.",
        "“Active projects” நடந்துகொண்டிருக்கும் Site-களின் list-ஐ திறக்கும்.",
        "Refill-க்கு எந்த Customer-களை call செய்ய வேண்டும் என்று இந்த list காட்டும்."
      ]
    },
    "projects-find": {
      "title": "ஒரு Project-ஐ கண்டுபிடியுங்கள்",
      "summary": "Status-படி Filter செய்யுங்கள் அல்லது பெயர், code, Customer, Site மூலம் Search செய்யுங்கள்.",
      "steps": [
        "அந்த Project-களை மட்டும் காட்ட ஒரு Status-ஐ tap செய்யுங்கள்.",
        "பெயர், code, Customer அல்லது Site மூலம் Search செய்யுங்கள்; டைப் செய்யும்போதே list மாறும்.",
        "Costing sheet-ஐ திறக்க Project பெயரை tap செய்யுங்கள்."
      ]
    },
    "projects-my-sites": {
      "title": "உங்கள் Site-களை மட்டும் பாருங்கள்",
      "summary": "Engineer-கள் தங்களுக்கு assign ஆன Project-களை மட்டும் list-இல் காட்டலாம்.",
      "steps": [
        "“My projects”-ஐ tick செய்யுங்கள்.",
        "தேர்ந்தெடுத்தவுடனே list உங்கள் Site-களை மட்டும் காட்டும்.",
        "Budget, spend பார்க்க ஒரு Site-ஐ திறங்கள்."
      ],
      "tips": [
        "உங்களுக்கு assign ஆன Project-களுக்கு மட்டுமே costing காட்டப்படும்."
      ]
    },
    "projects-portfolio": {
      "title": "நடக்கும் எல்லா Project-களின் totals பாருங்கள்",
      "summary": "நடக்கும் எல்லா Project-களுக்கும் contract value, spend, இன்னும் வர வேண்டிய பணம் பாருங்கள்.",
      "steps": [
        "இந்த totals planning, active, on hold Project-களை உள்ளடக்கும்.",
        "நடக்கும் வேலைகளை மட்டும் பார்க்க “Active” tap செய்யுங்கள்.",
        "“Margin”, “Net due” ஒவ்வொரு Project-இன் நிலையை காட்டும்."
      ]
    },
    "projects-create": {
      "title": "புதிய Project தொடங்குங்கள்",
      "summary": "Order கிடைத்ததும் Project-ஐ create செய்யுங்கள், அப்போதுதான் cost-களை அதில் book செய்ய முடியும்.",
      "steps": [
        "“New project” tap செய்யுங்கள்.",
        "Project-க்கு தெளிவான பெயர் கொடுங்கள்.",
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "Value-ஐ copy செய்ய won Quotation-ஐ link செய்யுங்கள்.",
        "எல்லாம் நிரப்பியதும் “Create project” tap செய்யுங்கள்."
      ]
    },
    "projects-new-from-quote": {
      "title": "Won Quotation-இல் இருந்து Project create செய்யுங்கள்",
      "summary": "Quotation-ஐ link செய்தால் contract value, budget தானாக நிரம்பும்.",
      "steps": [
        "Project பெயரை டைப் செய்யுங்கள்.",
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "இந்த Customer-இன் won Quotation-ஐ தேர்ந்தெடுங்கள்.",
        "இதை நடத்தப்போகும் Site Engineer-ஐ தேர்ந்தெடுங்கள்.",
        "Start date-ஐ set செய்யுங்கள்.",
        "Site address-ஐ enter செய்யுங்கள்.",
        "Save செய்ய “Create project” tap செய்யுங்கள்."
      ],
      "tips": [
        "Project-ஐ create செய்யும் Engineer தானாகவே அதன் Engineer ஆக set ஆவார்."
      ]
    },
    "projects-new-budget": {
      "title": "Contract value, budget set செய்யுங்கள்",
      "summary": "Budget-ஐ வைத்துதான் budget burn bar, over budget எச்சரிக்கை வேலை செய்யும்.",
      "steps": [
        "Customer தரும் தொகையை GST இல்லாமல் enter செய்யுங்கள்.",
        "Material, Site cost-களுக்கான planned spend-ஐ enter செய்யுங்கள்.",
        "“Create project” tap செய்யுங்கள். இவற்றை வைத்து Margin கணக்கிடப்படும்."
      ],
      "tips": [
        "Link செய்த Quotation-இல் இருந்து copy செய்ய இரண்டையும் காலியாக விடுங்கள்."
      ]
    },
    "projects-check-profit": {
      "title": "Project-இன் profit பாருங்கள்",
      "summary": "Margin, எதற்கு எவ்வளவு செலவு, வாங்கிய rate vs விற்ற rate பாருங்கள்.",
      "steps": [
        "“Costing” Tab-ஐ திறங்கள்.",
        "எல்லா cost-களுக்கும் பிறகு மீதம் இருப்பது Margin.",
        "Materials, ஒவ்வொரு Expense வகைக்குமான spend-ஐ பாருங்கள்.",
        "Contract value-இல் இருந்து actual cost-ஐ கழித்தது Profit.",
        "Bill செய்தது, வந்தது, இன்னும் வர வேண்டியது பாருங்கள்.",
        "Rate-களை ஒப்பிட “Buy vs sell” திறங்கள்.",
        "விற்கும் rate-ஐ விட அதிகமாக வாங்கிய lines நஷ்டம் தரும்."
      ]
    },
    "projects-budget-spend": {
      "title": "உங்கள் Site-இன் budget, materials பாருங்கள்",
      "summary": "Engineer-கள் budget, இதுவரை spend, Site-க்கு அனுப்பிய material பார்ப்பார்கள்.",
      "steps": [
        "இந்த Site-க்கான planned spend தான் Budget.",
        "Actual cost material, Approve ஆன Expense-களை மட்டுமே எண்ணும்.",
        "Spend budget-ஐ தாண்டினால் bar சிவப்பாக மாறும்.",
        "Site-க்கு என்ன போனது என்று பார்க்க “Materials” திறங்கள்.",
        "ஒவ்வொரு item-ஐயும் Site-க்கு வந்ததுடன் சரிபாருங்கள்."
      ],
      "tips": [
        "Office-க்கு Site update சேர்க்க வலது பக்கம் உள்ள note box-ஐ பயன்படுத்துங்கள்."
      ]
    },
    "projects-add-site-expense": {
      "title": "இந்த Project-க்கு Site expense சேருங்கள்",
      "summary": "Petrol, lodging, labour செலவை நீங்கள் பார்க்கும் Project-இல் நேராக book செய்யுங்கள்.",
      "steps": [
        "“Expenses” Tab-ஐ திறங்கள்.",
        "Approve ஆன Voucher-கள் மட்டுமே actual cost-இல் சேரும்.",
        "புதிய Voucher enter செய்ய “Add expense” tap செய்யுங்கள்.",
        "தொகையை enter செய்து, Project சரியா என்று பாருங்கள்."
      ]
    },
    "projects-history": {
      "title": "Project-இல் நடந்த எல்லாவற்றையும் பாருங்கள்",
      "summary": "“History” Tab ஒவ்வொரு quote, Delivery, bill, Payment, Expense-ஐயும் தேதிப்படி காட்டும்.",
      "steps": [
        "“History” Tab-ஐ திறங்கள்.",
        "நீங்கள் பார்க்க விரும்பும் event வகைகளை tick செய்யுங்கள்.",
        "புதியது முதலில் அல்லது பழையது முதலில் என்று தேர்ந்தெடுங்கள்.",
        "வகையை tick செய்தவுடன் அல்லது order-ஐ மாற்றியவுடன் history மாறும்.",
        "ஒவ்வொரு நாளும் என்ன நடந்தது என்று தொகைகளுடன் காட்டும்.",
        "Print செய்ய அல்லது PDF ஆக save செய்ய “Printable view” tap செய்யுங்கள்."
      ]
    },
    "projects-billing-orders": {
      "title": "Project-இன் billing, Delivery-களை பாருங்கள்",
      "summary": "Invoice-கள், Receipt-கள், ஒவ்வொரு Customer Order-இலும் எவ்வளவு Delivery ஆனது என்று பாருங்கள்.",
      "steps": [
        "“Billing” Tab-ஐ திறங்கள்.",
        "இந்த Project-க்கு போட்ட Sales invoice-கள்.",
        "வந்த Payment-கள், Advance-களும் சேர்த்து.",
        "“Orders” Tab-ஐ திறங்கள்.",
        "ஒவ்வொரு Order-இலும் எவ்வளவு Delivery ஆனது என்று bar காட்டும்."
      ]
    },
    "projects-edit-status": {
      "title": "Project-இன் Status அல்லது தேதிகளை மாற்றுங்கள்",
      "summary": "Project-ஐ active, on hold அல்லது completed-க்கு மாற்றுங்கள், அதன் தேதிகளை சரிசெய்யுங்கள்.",
      "steps": [
        "புதிய Status-ஐ தேர்ந்தெடுங்கள், உதாரணமாக “Active” அல்லது “Completed”.",
        "Start date-ஐ சரிபாருங்கள்.",
        "தேவைப்பட்டால் Site address-ஐ திருத்துங்கள்.",
        "“Save changes” tap செய்யுங்கள்."
      ],
      "tips": [
        "Completed, closed Project-கள் புதிய Expense voucher-களுக்கு இனி காட்டப்படாது."
      ]
    },
    "projects-reassign-engineer": {
      "title": "வேறு Site Engineer-ஐ assign செய்யுங்கள்",
      "summary": "Owner மட்டுமே Project-ஐ வேறு Engineer-க்கு மாற்ற முடியும்.",
      "steps": [
        "புதிய Site Engineer-ஐ தேர்ந்தெடுங்கள்.",
        "“Save changes” tap செய்யுங்கள்.",
        "இப்போது Project அவருடைய “My projects”-இல் காட்டப்படும்."
      ]
    },
    "projects-history-print": {
      "title": "Project history-ஐ Print செய்யுங்கள்",
      "summary": "எதை சேர்க்க வேண்டும் என்று தேர்ந்தெடுத்து, Print செய்யுங்கள் அல்லது PDF ஆக save செய்யுங்கள்.",
      "steps": [
        "சேர்க்க வேண்டிய event வகைகளை tick செய்யுங்கள்.",
        "Tick செய்தவுடன் அல்லது order-ஐ மாற்றியவுடன் sheet மாறும்.",
        "மேலே உள்ள “Print or save PDF” tap செய்யுங்கள்."
      ]
    },
    "projects-history-pdf": {
      "title": "History-ஐ Customer-உடன் share செய்யுங்கள்",
      "summary": "அனுப்புவதற்கு Invoice-கள், Payment-களை மட்டும் PDF ஆக save செய்யுங்கள்.",
      "steps": [
        "“Invoice”, “Payment” மட்டும் tick செய்யுங்கள். Sheet உடனே மாறும்.",
        "“Print or save PDF” tap செய்து, “Save as PDF” தேர்ந்தெடுங்கள்."
      ]
    },
    "expenses-submit-voucher": {
      "title": "Petrol அல்லது lodging Voucher submit செய்யுங்கள்",
      "summary": "Petrol bunk அல்லது lodge-இலேயே, ஒரு நிமிடத்துக்குள் Site expense-ஐ enter செய்யுங்கள்.",
      "steps": [
        "“New voucher” tap செய்யுங்கள்.",
        "Bill-இல் உள்ள தொகையை enter செய்யுங்கள்.",
        "Category-ஐ தேர்ந்தெடுங்கள், உதாரணமாக “Petrol” அல்லது “Lodging”.",
        "இந்த Expense எந்த Site-க்கு என்று தேர்ந்தெடுங்கள்.",
        "Bill அல்லது Receipt எண்ணை enter செய்யுங்கள்.",
        "“Submit voucher” tap செய்யுங்கள். Voucher திறக்கும்.",
        "“Add a photo of the bill” tap செய்து photo எடுங்கள். Paper bill-ஐயும் வைத்துக்கொள்ளுங்கள்."
      ]
    },
    "expenses-track-mine": {
      "title": "உங்கள் Voucher Approve ஆனதா என்று பாருங்கள்",
      "summary": "உங்கள் Voucher-களில் எவை Approve ஆனது, காத்திருக்கிறது, reject ஆனது என்று பாருங்கள்.",
      "steps": [
        "ஒரு Status-ஐ tap செய்யுங்கள், உதாரணமாக “Awaiting approval”.",
        "பார்க்க வேண்டிய மாதத்தை தேர்ந்தெடுங்கள்; டைப் செய்யும்போதே list மாறும்.",
        "ஒவ்வொரு Voucher-உம் அதன் Status, தொகையை காட்டும்.",
        "Approve ஆன தொகைகள் Project cost-இல் சேர்க்கப்படும்."
      ],
      "tips": [
        "Reject ஆனதா? யார் review செய்தார்கள் என்று பார்க்க Voucher-ஐ திறந்து, புதிதாக ஒன்றை enter செய்யுங்கள்."
      ]
    },
    "expenses-approve": {
      "title": "Expense voucher-களை Approve செய்யுங்கள்",
      "summary": "நீங்கள் சரிபார்த்த Voucher-களை tick செய்து ஒன்றாக Approve செய்யுங்கள்.",
      "steps": [
        "Approval-க்காக எவ்வளவு காத்திருக்கிறது என்று இது காட்டும்.",
        "உங்களுக்காக காத்திருக்கும் Voucher-கள் இந்த bar-க்கு கீழே இருக்கும்.",
        "நீங்கள் சரிபார்த்த ஒவ்வொரு Voucher-ஐயும் tick செய்யுங்கள்.",
        "அல்லது எல்லாவற்றையும் select செய்ய மேலே உள்ள box-ஐ tick செய்யுங்கள்.",
        "Project cost-இல் சேர்க்க “Approve selected” tap செய்யுங்கள்.",
        "தவறான அல்லது duplicate Voucher-களுக்கு “Reject selected” பயன்படுத்துங்கள்."
      ],
      "tips": [
        "நீங்கள் Owner இல்லையென்றால் உங்கள் சொந்த Voucher-களை Approve செய்ய முடியாது."
      ]
    },
    "expenses-totals": {
      "title": "Category, Project வாரியாக spend பாருங்கள்",
      "summary": "மாதத்துக்கான totals, category, Project, office overhead என பிரித்து.",
      "steps": [
        "மாதம், category, Project அல்லது நபரை தேர்ந்தெடுங்கள்.",
        "“By category” பணம் எங்கே போனது என்று காட்டும்.",
        "“By project” ஒவ்வொரு Site-உம் எவ்வளவு செலவு செய்தது என்று காட்டும்.",
        "எந்த Project-க்கும் charge செய்யாத spend தான் Overhead."
      ]
    },
    "expenses-split-two-sites": {
      "title": "Voucher submit செய்து இரண்டு Site-களுக்கு பிரியுங்கள்",
      "summary": "இரண்டு Project-களுக்கு ஒரே பயணமா? இரண்டையும் சேர்த்து தொகையை பங்கிடுங்கள்.",
      "steps": [
        "Bill-இல் உள்ள முழு தொகையை enter செய்யுங்கள்.",
        "“Petrol / Fuel” தேர்ந்தெடுங்கள்.",
        "முதல் Site-ஐ தேர்ந்தெடுங்கள்.",
        "இரண்டாவது Site-க்கு “Add project” tap செய்யுங்கள்.",
        "இரண்டாவது Site-ஐ தேர்ந்தெடுங்கள்.",
        "தொகையை பங்கிட “Split equally” tap செய்யுங்கள்.",
        "முழு தொகையும் allocate ஆனது என்று இந்த line சொல்கிறதா என்று பாருங்கள்."
      ],
      "tips": [
        "சமமாக இல்லையா? ஒவ்வொரு பங்கையும் நீங்களே டைப் செய்யுங்கள். பங்குகளின் கூட்டு total-க்கு சமமாக இருக்க வேண்டும்."
      ]
    },
    "expenses-office-overhead": {
      "title": "Project இல்லாத office Expense-ஐ enter செய்யுங்கள்",
      "summary": "Project-ஐ காலியாக விட்டால் அது office overhead ஆக கணக்கில் வரும்.",
      "steps": [
        "தொகையை enter செய்யுங்கள்.",
        "Category-ஐ தேர்ந்தெடுங்கள்.",
        "யாருக்கு பணம் கொடுத்தீர்கள் என்று enter செய்யுங்கள்.",
        "எதற்காக என்று எழுதுங்கள்.",
        "Project தேர்ந்தெடுக்காவிட்டால், அது overhead ஆக கணக்கில் வரும்."
      ]
    },
    "expenses-add-several": {
      "title": "பல bill-களை ஒரே முறையில் enter செய்யுங்கள்",
      "summary": "ஒரு Voucher-ஐ submit செய்து, உடனே அடுத்ததை தொடங்குங்கள்.",
      "steps": [
        "முதல் bill-இன் தொகையை enter செய்யுங்கள்.",
        "Category-ஐ தேர்ந்தெடுங்கள்.",
        "Bill நேற்றையது என்றால் தேதியை மாற்றுங்கள்.",
        "தொடர்ந்து செய்ய “Submit and add another” tap செய்யுங்கள்."
      ]
    },
    "expenses-review-one": {
      "title": "ஒரு Voucher-ஐ Approve அல்லது reject செய்யுங்கள்",
      "summary": "விவரங்களை சரிபார்த்து, Project cost-இல் Approve செய்யுங்கள் அல்லது reject செய்யுங்கள்.",
      "steps": [
        "தொகை, bill எண், description-ஐ சரிபாருங்கள்.",
        "இந்த Voucher எந்த Project-களுக்கு charge ஆகிறது என்று பாருங்கள்.",
        "Bill photo-வை திறந்து அது தொகையுடன் பொருந்துகிறதா என்று பாருங்கள்.",
        "எல்லாம் சரியாக இருந்தால் “Approve voucher” tap செய்யுங்கள்.",
        "Bill தவறாக இருந்தால் “Reject voucher” tap செய்யுங்கள்."
      ]
    },
    "expenses-fix-mine": {
      "title": "Approve ஆகும் முன் Voucher-ஐ சரிசெய்யுங்கள்",
      "summary": "உங்கள் Voucher காத்திருக்கும்போதே அதை மாற்றலாம்.",
      "steps": [
        "“Edit voucher” tap செய்யுங்கள்.",
        "தொகையை திருத்துங்கள்.",
        "Project தவறாக இருந்தால் மாற்றுங்கள்.",
        "“Save changes” tap செய்யுங்கள்."
      ]
    },
    "expenses-delete-wrong": {
      "title": "தவறான Voucher-ஐ delete செய்யுங்கள்",
      "summary": "இன்னும் Approve ஆகாத duplicate அல்லது தவறான Voucher-ஐ நீக்குங்கள்.",
      "steps": [
        "Phone-இல், கீழே உள்ள “More” Menu-வை திறங்கள்.",
        "“Delete voucher” tap செய்யுங்கள்.",
        "Confirm செய்ய “Yes, delete voucher” tap செய்யுங்கள்."
      ]
    },
    "amc-find-contract": {
      "title": "Contract-ஐயும் அதன் அடுத்த visit-ஐயும் கண்டுபிடியுங்கள்",
      "summary": "Status-படி Filter செய்யுங்கள் அல்லது contract எண், Customer, Site மூலம் Search செய்யுங்கள்.",
      "steps": [
        "Contract-களை Filter செய்ய ஒரு Status-ஐ tap செய்யுங்கள்.",
        "Contract, Customer அல்லது Site மூலம் Search செய்யுங்கள்; டைப் செய்யும்போதே list மாறும்.",
        "“Next visit”, “Expiry” அடுத்து என்ன வருகிறது என்று காட்டும்.",
        "திறக்க contract எண்ணை tap செய்யுங்கள்."
      ]
    },
    "amc-my-visits": {
      "title": "இந்த வாரம் due ஆன visit-களை பாருங்கள்",
      "summary": "Engineer-கள் தங்கள் contract-களை மட்டும் list செய்து அடுத்த visit-ஐ திறக்கலாம்.",
      "steps": [
        "இந்த வாரம் due ஆன visit-களை இது எண்ணும், தாமதமானவையும் சேர்த்து.",
        "உங்களுடையவற்றை மட்டும் பார்க்க “My contracts” tick செய்யுங்கள்.",
        "Visit-ஐ பதிவு செய்ய ஒரு contract-ஐ திறங்கள்."
      ]
    },
    "amc-renewals": {
      "title": "Renewal-க்கு due ஆன contract-களை கண்டுபிடியுங்கள்",
      "summary": "அடுத்த 30 நாட்களில் முடியும் contract-களை lapse ஆகும் முன் பிடியுங்கள்.",
      "steps": [
        "“Renewals due in 30 days” tap செய்யுங்கள்.",
        "நீங்கள் வேலை செய்யும்போது “Ending in 30 days” tick ஆகவே இருக்கும்.",
        "ஒவ்வொன்றையும் திறந்து, முடியும் முன் renew செய்யுங்கள்."
      ]
    },
    "amc-add-contract": {
      "title": "புதிய AMC contract சேருங்கள்",
      "summary": "Contract save ஆனவுடனே visit-கள் உங்களுக்காக plan செய்யப்படும்.",
      "steps": [
        "“New contract” tap செய்யுங்கள்.",
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "நீங்கள் maintain செய்யப்போகும் ஒவ்வொரு system-ஐயும் tick செய்யுங்கள்.",
        "வருடத்துக்கு எத்தனை visit என்று enter செய்யுங்கள். Quarterly என்றால் 4.",
        "“Create contract” tap செய்யுங்கள்."
      ]
    },
    "amc-new-contract": {
      "title": "புதிய maintenance contract set up செய்யுங்கள்",
      "summary": "Customer, systems தேர்ந்தெடுத்தால், scope of work தானாக நிரம்பும்.",
      "steps": [
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "Site-ஐ நிரப்ப அவர்களின் Project-ஐ தேர்ந்தெடுங்கள்.",
        "Cover ஆகும் ஒவ்வொரு system-ஐயும் tick செய்யுங்கள்.",
        "நீங்கள் போட்ட tick-களை வைத்து scope நிரம்பும். தாராளமாக edit செய்யலாம்.",
        "Start date-ஐ set செய்யுங்கள். End date ஒரு வருடம் முன்னே நகரும்.",
        "வருடத்துக்கு எத்தனை preventive visit என்று enter செய்யுங்கள்.",
        "“Create contract” tap செய்யுங்கள்."
      ]
    },
    "amc-new-terms": {
      "title": "Billing, breakdown response time set செய்யுங்கள்",
      "summary": "Value, billing frequency, coverage, நாம் எவ்வளவு சீக்கிரம் respond செய்ய வேண்டும்.",
      "steps": [
        "Contract value-ஐ GST இல்லாமல் enter செய்யுங்கள்.",
        "எவ்வளவு அடிக்கடி bill செய்வீர்கள் என்று தேர்ந்தெடுங்கள், உதாரணமாக “Quarterly”.",
        "Comprehensive அல்லது non comprehensive தேர்ந்தெடுங்கள்.",
        "Breakdown response time-ஐ மணி நேரத்தில் enter செய்யுங்கள்.",
        "இந்த contract-க்கான Engineer-ஐ தேர்ந்தெடுங்கள்."
      ]
    },
    "amc-record-next-visit": {
      "title": "அடுத்த visit-ஐ பதிவு செய்யுங்கள்",
      "summary": "அடுத்த planned visit-ஐ திறந்து அதன் checklist-ஐ நிரப்புங்கள்.",
      "steps": [
        "“Visits” Tab-ஐ திறங்கள்.",
        "Visit-கள் contract வருடம் முழுவதும் plan செய்யப்பட்டுள்ளன.",
        "அடுத்த planned visit-இல் “Record visit” tap செய்யுங்கள்.",
        "அல்லது page-இன் மேலே உள்ள “Record visit”-ஐ பயன்படுத்துங்கள்."
      ]
    },
    "amc-log-call-on-contract": {
      "title": "இந்த contract-இல் breakdown call-ஐ log செய்யுங்கள்",
      "summary": "இந்த contract-இன் response time தானாக call-க்கு வரும்.",
      "steps": [
        "“Service calls” Tab-ஐ திறங்கள்.",
        "இந்த contract-இன் பழைய call-கள், அவற்றின் SLA.",
        "“Log a call” tap செய்யுங்கள்.",
        "Customer என்ன சொன்னார் என்று விவரியுங்கள்."
      ]
    },
    "amc-renew-contract": {
      "title": "Contract-ஐ renew செய்யுங்கள்",
      "summary": "அதே systems, scope, terms உடன் அடுத்த contract-ஐ create செய்யும்.",
      "steps": [
        "“Renew and assign” திறங்கள்.",
        "புதிய start date-ஐ சரிபாருங்கள்.",
        "விலை ஏறியிருந்தால் value-ஐ மாற்றுங்கள்.",
        "அடுத்த contract-ஐ create செய்ய “Renew contract” tap செய்யுங்கள்."
      ]
    },
    "amc-change-engineer": {
      "title": "Contract-இல் Engineer-ஐ மாற்றுங்கள்",
      "summary": "வரவிருக்கும் visit-கள் புதிய Engineer-க்கு மாறும்.",
      "steps": [
        "“Renew and assign” திறங்கள்.",
        "புதிய Engineer-ஐ தேர்ந்தெடுங்கள்.",
        "“Save engineer” tap செய்யுங்கள்."
      ]
    },
    "amc-bill-contract": {
      "title": "AMC contract-க்கு bill போடுங்கள்",
      "summary": "இந்த billing period-இல் என்ன due என்று பார்த்து Invoice போடுங்கள்.",
      "steps": [
        "“Billing” Tab-ஐ திறங்கள்.",
        "“Due this period” என்பது இப்போது bill செய்ய வேண்டிய தொகை.",
        "இந்த period-க்கு bill செய்ய “Create invoice” tap செய்யுங்கள்."
      ]
    },
    "amc-visit-checklist": {
      "title": "உங்கள் Phone-இல் checklist உடன் AMC visit-ஐ பதிவு செய்யுங்கள்",
      "summary": "ஒவ்வொரு item-ஐயும் OK அல்லது Not OK என mark செய்து, remarks சேர்த்து, report-ஐ Save செய்யுங்கள்.",
      "steps": [
        "நீங்கள் எத்தனை items check செய்தீர்கள் என்று bar காட்டும்.",
        "வேலை செய்யும் ஒவ்வொரு item-க்கும் “OK” tap செய்யுங்கள்.",
        "ஏதாவது பழுதாக இருந்தால் “Not OK” tap செய்யுங்கள்.",
        "என்ன பிரச்சனை என்று remark box-இல் எழுதுங்கள்.",
        "ஒரு section-ஐ வேகமாக முடிக்க “Mark rest OK” tap செய்யுங்கள்.",
        "உங்கள் findings, readings-ஐ எழுதுங்கள்.",
        "முடிந்ததும் “Save visit report” tap செய்யுங்கள்."
      ],
      "tips": [
        "Not OK items Print செய்த report-இல் சிவப்பில் தெரியும், அதனால் office repair-க்கு quote போட முடியும்."
      ]
    },
    "amc-visit-signoff": {
      "title": "Customer-இன் sign-off வாங்குங்கள்",
      "summary": "Recommendations-ஐயும், visit-ஐ ஏற்றுக்கொண்ட நபரின் பெயரையும் சேருங்கள்.",
      "steps": [
        "Visit தேதியை சரிபாருங்கள்.",
        "Quote போட வேண்டிய repairs அல்லது spares-ஐ குறித்துக்கொள்ளுங்கள்.",
        "Sign-off செய்த நபரின் பெயரை டைப் செய்யுங்கள்.",
        "“Save visit report” tap செய்யுங்கள்."
      ]
    },
    "amc-visit-reschedule": {
      "title": "Visit-ஐ reschedule செய்யுங்கள் அல்லது missed என mark செய்யுங்கள்",
      "summary": "Visit-ஐ மாற்ற வேண்டியிருந்தால் அல்லது நடக்க முடியாவிட்டால் office-க்கு தெரியப்படுத்துங்கள்.",
      "steps": [
        "Site-உடன் ஒப்புக்கொண்ட புதிய தேதியை தேர்ந்தெடுங்கள்.",
        "“Reschedule visit” tap செய்யுங்கள்.",
        "அல்லது visit ஏன் நடக்கவில்லை என்று எழுதுங்கள்.",
        "பிறகு “Mark missed” tap செய்யுங்கள்."
      ]
    },
    "amc-visit-take": {
      "title": "Visit-ஐ எடுத்துக்கொள்ளுங்கள் அல்லது அதன் Engineer-ஐ assign செய்யுங்கள்",
      "summary": "Visit-ஐ உங்கள் பெயரில் போடுங்கள், அல்லது யார் போவது என்று தேர்ந்தெடுங்கள்.",
      "steps": [
        "Site address, Customer Phone-ஐ சரிபாருங்கள்.",
        "உங்கள் பெயரில் போட “Take this visit” tap செய்யுங்கள்.",
        "Office staff அதற்கு பதிலாக list-இல் இருந்து Engineer-ஐ தேர்ந்தெடுப்பார்கள்."
      ]
    },
    "amc-print-contract": {
      "title": "கையெழுத்துக்காக contract-ஐ Print செய்யுங்கள்",
      "summary": "Contract sheet-ஐ Print செய்யுங்கள் அல்லது PDF ஆக save செய்யுங்கள்.",
      "steps": [
        "Sheet-இல் Customer, systems, scope-ஐ சரிபாருங்கள்.",
        "மேலே உள்ள “Print or save PDF” tap செய்யுங்கள்.",
        "உங்கள் printer-ஐ தேர்ந்தெடுங்கள், அல்லது “Save as PDF”."
      ]
    },
    "amc-print-share": {
      "title": "Contract-ஐ PDF ஆக Email செய்யுங்கள்",
      "summary": "PDF-ஐ save செய்து Email அல்லது WhatsApp-இல் attach செய்யுங்கள்.",
      "steps": [
        "“Print or save PDF” tap செய்யுங்கள்.",
        "Printer ஆக “Save as PDF” தேர்ந்தெடுங்கள்.",
        "PDF-ஐ உங்கள் Email அல்லது WhatsApp-இல் attach செய்யுங்கள்."
      ]
    },
    "amc-visit-print-report": {
      "title": "Visit report-ஐ Print செய்யுங்கள்",
      "summary": "Customer-இன் file-க்காக report-ஐ Print செய்யுங்கள் அல்லது PDF ஆக save செய்யுங்கள்.",
      "steps": [
        "Checklist, findings, sign-off-ஐ சரிபாருங்கள்.",
        "மேலே உள்ள “Print or save PDF” tap செய்யுங்கள்.",
        "உங்கள் printer-ஐ தேர்ந்தெடுங்கள், அல்லது “Save as PDF”."
      ]
    },
    "amc-visit-print-share": {
      "title": "Report-ஐ Customer-க்கு அனுப்புங்கள்",
      "summary": "உங்கள் Phone-இல் PDF-ஐ save செய்து WhatsApp-இல் share செய்யுங்கள்.",
      "steps": [
        "“Print or save PDF” tap செய்யுங்கள்.",
        "“Save as PDF” தேர்ந்தெடுங்கள்.",
        "PDF-ஐ Customer-உடன் WhatsApp-இல் share செய்யுங்கள்."
      ]
    },
    "amc-edit-contract": {
      "title": "Contract-ஐ edit செய்யுங்கள் அல்லது Site Engineer-ஐ assign செய்யுங்கள்",
      "summary": "Contract save ஆன பிறகும் site, scope, systems, தேதிகள், value, visits, Engineer-ஐ மாற்றலாம்.",
      "steps": [
        "Site Engineer மேலே தெரியும். யாரும் assign ஆகவில்லை என்றால் “Assign” tap செய்யுங்கள்.",
        "எந்த விவரத்தையும் மாற்ற “Edit contract” tap செய்யுங்கள்.",
        "Form-ஐ Save செய்யுங்கள். வரும் visit-கள் புதிய Engineer-க்கு மாறும்."
      ]
    },
    "amc-ext-register": {
      "title": "Contract-இல் உள்ள extinguisher-களைப் பாருங்கள்",
      "summary": "Customer-இன் fire extinguisher-கள் site வாரியாக, refill, HP test தேதிகளுடன்.",
      "steps": [
        "“Extinguishers” tab-ஐ திறங்கள்.",
        "ஒவ்வொரு site-உம் அதன் எண்ணிக்கையையும் கீழே முழு list-ஐயும் காட்டும்.",
        "Customer-இன் Excel-ஐ ஏற்ற “Import extinguisher list” tap செய்யுங்கள்.",
        "“Blank sheet” குழு கையால் tick செய்ய list-ஐ Print செய்யும்."
      ]
    },
    "amc-edit-contract-form": {
      "title": "தேதிகள், visits அல்லது Engineer-ஐ மாற்றுங்கள்",
      "summary": "மாற்றங்களை Save செய்யுங்கள். தேதிகள் அல்லது ஆண்டுக்கான visits மாறினால் வரும் visit-களை மீண்டும் plan செய்யுங்கள்.",
      "steps": [
        "Site Engineer-ஐ தேர்ந்தெடுங்கள். வரும் visit-கள் அவருக்கு மாறும்.",
        "தேவைப்பட்டால் ஆண்டுக்கான visits அல்லது தேதிகளை மாற்றுங்கள்.",
        "வரும் visit-களை மீண்டும் plan செய்ய tick-ஐ வைத்திருங்கள். முடிந்த, தவறிய visit-கள் ஒருபோதும் மாறாது.",
        "“Save contract” tap செய்யுங்கள்."
      ]
    },
    "amc-ext-import": {
      "title": "Customer-இன் extinguisher list-ஐ Import செய்யுங்கள்",
      "summary": "Sheet-ஐ upload செய்து, columns, preview-ஐ சரிபார்த்து, Import செய்யுங்கள்.",
      "steps": [
        "Blank template-ஐ download செய்யுங்கள், அல்லது Customer-இன் சொந்த sheet-களைப் பயன்படுத்துங்கள்.",
        "Excel அல்லது CSV file-ஐ தேர்ந்தெடுங்கள்.",
        "கிடைத்த site-கள், rows-ஐ பார்க்க “Preview” tap செய்யுங்கள்.",
        "தவறான column தேர்வானால் மாற்றி, மீண்டும் Preview செய்யுங்கள்.",
        "“Import” tap செய்யுங்கள். அதே file-ஐ மீண்டும் ஏற்றினால் update ஆகும், இரண்டு முறை சேராது."
      ],
      "tips": [
        "தேதிகள் 12-06-2026, 12.06.2026 அல்லது Excel தேதிகளாக இருக்கலாம். Sheet-இல் எதுவும் flag செய்யப்படாது, மறுக்கப்படாது."
      ]
    },
    "amc-ext-checks": {
      "title": "Visit-இல் ஒவ்வொரு extinguisher-ஐயும் check செய்யுங்கள்",
      "summary": "சரியானவற்றை OK என mark செய்து, காணாமல் போன, refill தேவையான, சேதமான unit-களைக் குறித்து, Save செய்யுங்கள்.",
      "steps": [
        "Cylinder எண் அல்லது location மூலம் unit-ஐத் தேடுங்கள்.",
        "இடத்தில் சரியாக உள்ள unit-க்கு “OK” tap செய்யுங்கள்.",
        "பிரச்சனை இருந்தால் Missing, Refill due, Damaged அல்லது Other தேர்ந்தெடுங்கள்.",
        "Report-க்கு ஒரு remark எழுதுங்கள்.",
        "ஒரு site-இன் மீதியை முடிக்க “Mark all OK” tap செய்யுங்கள்.",
        "முடிந்ததும் “Save and finish visit” tap செய்யுங்கள்."
      ],
      "tips": [
        "“Save progress” visit-ஐ முடிக்காமல் உங்கள் tick-களை வைத்திருக்கும், பின்னர் தொடரலாம்."
      ]
    },
    "amc-ext-print-report": {
      "title": "Fire extinguishers monthly report-ஐ Print செய்யுங்கள்",
      "summary": "நிரப்பிய report-ஐ, அல்லது கையால் tick செய்ய blank sheet-ஐ Print செய்யுங்கள்.",
      "steps": [
        "Remarks உள்ள report-க்கும் blank sheet-க்கும் இடையே மாறுங்கள்.",
        "“Print or save PDF” tap செய்யுங்கள். ஒவ்வொரு site-உம் தனி page-இல் Print ஆகும்.",
        "PDF-ஐ Customer-உடன் share செய்யுங்கள்."
      ]
    },
    "amc-ext-master-list": {
      "title": "Fire extinguisher master list-ஐ Print செய்யுங்கள்",
      "summary": "ஒவ்வொரு site-க்கும் கடைசி, அடுத்த refill தேதிகளுடன் border உள்ள ஒரு page.",
      "steps": [
        "List-ஐ சரிபாருங்கள். ஒவ்வொரு site-உம் புதிய page-இல் தொடங்கும்.",
        "“Print or save PDF” tap செய்யுங்கள்.",
        "Customer-இடம் கொடுங்கள் அல்லது site file-இல் வைத்திருங்கள்."
      ],
      "tips": [
        "இந்த layout-இல் உள்ள master list-ஐ Excel-இல் இருந்து மீண்டும் Import செய்யவும் முடியும்."
      ]
    },
    "amc-hydrant-sheet": {
      "title": "Hydrant check sheet-ஐ Print செய்யுங்கள்",
      "summary": "ஒவ்வொரு வாரமும் tick செய்ய site-க்கு ஒரு blank மாதாந்திர sheet கொடுங்கள்.",
      "steps": [
        "“Print or save PDF” tap செய்யுங்கள்.",
        "Site குழு ஒவ்வொரு வாரமும் ஒவ்வொரு check point-ஐயும் tick செய்யும்.",
        "அடுத்த visit-இல் கையொப்பமிட்ட sheet-ஐ வாங்குங்கள்."
      ]
    },
    "sc-read-board": {
      "title": "Service call board-ஐ படியுங்கள்",
      "summary": "Call-கள் “Open”-இல் இருந்து “Assigned”, “In progress”, “Resolved”-க்கு நகரும்.",
      "steps": [
        "வேலை நடக்க நடக்க call-கள் இடமிருந்து வலமாக நகரும்.",
        "யாராவது எடுக்கும் வரை புதிய call-கள் இங்கே காத்திருக்கும்.",
        "“Past SLA” deadline-ஐ தவறவிட்ட call-களை எண்ணும்.",
        "திறக்க ஒரு call-ஐ tap செய்யுங்கள்."
      ],
      "tips": [
        "சிவப்பு border என்றால் response deadline தாண்டிவிட்டது."
      ]
    },
    "sc-start-work": {
      "title": "உங்கள் call-இல் வேலையை தொடங்கி முடியுங்கள்",
      "summary": "Engineer-கள் Site-இல் call-ஐ start செய்து, சரியானதும் resolved என mark செய்வார்கள்.",
      "steps": [
        "உங்கள் call-களை பார்க்க “Only mine” tick செய்யுங்கள்.",
        "Site-க்கு போய் சேர்ந்ததும் “Start work” tap செய்யுங்கள்.",
        "பழுது சரியானதும் “Mark resolved” tap செய்யுங்கள்."
      ]
    },
    "sc-log-breakdown": {
      "title": "Breakdown call-ஐ log செய்து Engineer-ஐ assign செய்யுங்கள்",
      "summary": "Response deadline track ஆக complaint-ஐ பதிவு செய்யுங்கள்.",
      "steps": [
        "“Log a call” tap செய்யுங்கள்.",
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "அவர்களின் AMC response deadline-ஐ set செய்யும்.",
        "எவ்வளவு அவசரம் என்று தேர்ந்தெடுங்கள்.",
        "போகப்போகும் Engineer-ஐ தேர்ந்தெடுங்கள்.",
        "Customer என்ன சொன்னார் என்று விவரியுங்கள்.",
        "“Log call” tap செய்யுங்கள்."
      ]
    },
    "sc-new-log-call": {
      "title": "Customer-இடம் இருந்து வந்த call-ஐ log செய்யுங்கள்",
      "summary": "யார் call செய்தார், என்ன பிரச்சனை, எவ்வளவு அவசரம் என்று நிரப்புங்கள்.",
      "steps": [
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "AMC-ஐ சரிபாருங்கள். AMC இல்லையென்றால் chargeable call.",
        "யார் call செய்தார், அவர் Phone எண் enter செய்யுங்கள்.",
        "System-ஐ தேர்ந்தெடுங்கள், அல்லது “Not sure”.",
        "Priority-ஐ தேர்ந்தெடுங்கள்.",
        "என்ன பிரச்சனை என்று விவரியுங்கள்.",
        "“Log call” tap செய்யுங்கள்."
      ]
    },
    "sc-new-attend-myself": {
      "title": "நீங்களே attend செய்யும் call-ஐ log செய்யுங்கள்",
      "summary": "Engineer-கள் Site-இலேயே complaint-ஐ log செய்து உடனே எடுத்துக்கொள்ளலாம்.",
      "steps": [
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "பழுதை விவரியுங்கள்.",
        "Call-ஐ நீங்களே எடுக்க “Me” தேர்ந்தெடுங்கள்.",
        "“Log call” tap செய்யுங்கள்."
      ]
    },
    "sc-assign-engineer": {
      "title": "Call-க்கு Engineer-ஐ assign செய்யுங்கள்",
      "summary": "யார் போவது என்று தேர்ந்தெடுங்கள். Call “Assigned”-க்கு நகரும்.",
      "steps": [
        "Customer என்ன சொன்னார் என்று படியுங்கள்.",
        "AMC, response deadline-ஐ சரிபாருங்கள்.",
        "Engineer-ஐ தேர்ந்தெடுங்கள்.",
        "“Save engineer” tap செய்யுங்கள்."
      ]
    },
    "sc-resolve-call": {
      "title": "Call-ஐ resolve செய்து என்ன செய்தீர்கள் என்று பதிவு செய்யுங்கள்",
      "summary": "செய்த வேலையை எழுதி, AMC-க்கு வெளியே உள்ள charge-ஐ mark செய்யுங்கள்.",
      "steps": [
        "வேலை தொடங்கும்போது “Start work” tap செய்யுங்கள்.",
        "Site-இல் என்ன செய்தீர்கள் என்று எழுதுங்கள்.",
        "வேலை AMC-க்கு வெளியே என்றால் “Chargeable” tick செய்யுங்கள்.",
        "Charge-ஐ GST இல்லாமல் enter செய்யுங்கள்.",
        "வேலையை முடிக்க “Mark resolved” tap செய்யுங்கள்."
      ]
    },
    "sc-take-and-call": {
      "title": "Call-ஐ எடுத்து Customer-க்கு Phone செய்யுங்கள்",
      "summary": "Assign ஆகாத call-ஐ உங்கள் பெயரில் போட்டு Site-க்கு call செய்யுங்கள்.",
      "steps": [
        "யாரும் பார்க்கவில்லையென்றால் “Take this call” tap செய்யுங்கள்.",
        "Site-க்கு Phone செய்ய “Call customer” tap செய்யுங்கள்.",
        "எப்போது log ஆனது, எப்போது due என்று History காட்டும்."
      ]
    },
    "sc-bill-call": {
      "title": "Chargeable call-க்கு bill போடுங்கள்",
      "summary": "Resolve ஆன call-இன் charge-ஐ சரிபார்த்து Invoice போடுங்கள்.",
      "steps": [
        "Chargeable என mark செய்த, resolve ஆன call-ஐ திறங்கள்.",
        "தேவைப்பட்டால் தொகையை சரிசெய்து “Update charge” tap செய்யுங்கள்.",
        "Customer-க்கு bill போட “Create invoice” tap செய்யுங்கள்."
      ]
    },
    "refills-record-several": {
      "title": "அடுத்த due தேதி நகர Refill-ஐ பதிவு செய்யுங்கள்",
      "summary": "நீங்கள் service செய்த extinguisher-களை select செய்து ஒரே முறையில் பதிவு செய்யுங்கள்.",
      "steps": [
        "நீங்கள் service செய்த Customer-ஐ தேர்ந்தெடுங்கள்; டைப் செய்யும்போதே list மாறும்.",
        "நீங்கள் Refill செய்த ஒவ்வொரு extinguisher-ஐயும் tick செய்யுங்கள்.",
        "“Record refill” tap செய்யுங்கள்.",
        "Refill செய்த தேதியை enter செய்யுங்கள்.",
        "“Refill”, “Service”, “HPT” அல்லது “Replacement” தேர்ந்தெடுங்கள்.",
        "“Save service record” tap செய்யுங்கள். Due தேதி முன்னே நகரும்."
      ]
    },
    "refills-due-list": {
      "title": "எந்த Refill-கள் due என்று பாருங்கள்",
      "summary": "தாமதமான, வரவிருக்கும் Refill-களை Customer வாரியாக கண்டுபிடியுங்கள்.",
      "steps": [
        "இந்த tiles தாமதமான, சீக்கிரம் due ஆகும் units-ஐ எண்ணும்.",
        "“Overdue” அல்லது “Due in 10 days” tap செய்யுங்கள்.",
        "ஒவ்வொரு row-உம் type, quantity, அடுத்த due தேதியை காட்டும்.",
        "“By customer” முதலில் யாரை call செய்ய வேண்டும் என்று காட்டும்."
      ]
    },
    "refills-whatsapp-reminder": {
      "title": "WhatsApp-இல் Refill reminder அனுப்புங்கள்",
      "summary": "ஒரு Customer-இன் due ஆன extinguisher-களுக்கு ready message-ஐ copy செய்யுங்கள்.",
      "steps": [
        "ஒரு Customer-இன் due ஆன extinguisher-களை tick செய்யுங்கள்.",
        "எத்தனை units தேர்ந்தெடுத்தீர்கள் என்று bar காட்டும்.",
        "“Copy WhatsApp reminder” tap செய்யுங்கள்.",
        "அதை WhatsApp-இல் paste செய்து Customer-க்கு அனுப்புங்கள்."
      ],
      "tips": [
        "Customer-களுக்கு ஒருபோதும் தானாக message போகாது. எப்போது அனுப்புவது என்று நீங்களே முடிவு செய்யுங்கள்."
      ]
    },
    "refills-quote": {
      "title": "Refill Quotation போடுங்கள்",
      "summary": "தேர்ந்தெடுத்த extinguisher-களை ஒரே tap-இல் Quotation ஆக மாற்றுங்கள்.",
      "steps": [
        "ஒரு Customer-இன் due ஆன extinguisher-களை tick செய்யுங்கள்.",
        "“Create refill quotation” tap செய்யுங்கள்.",
        "அந்த extinguisher-கள் list ஆன புதிய quote திறக்கும்."
      ]
    },
    "refills-add-customer": {
      "title": "Customer-இன் extinguisher-களை சேருங்கள்",
      "summary": "புதிய Site-இன் extinguisher-களையும் அவற்றின் Refill தேதிகளையும் track செய்ய தொடங்குங்கள்.",
      "steps": [
        "“Add assets” tap செய்யுங்கள்.",
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "கடைசி Refill தேதியை enter செய்யுங்கள்.",
        "Extinguisher type-ஐ டைப் செய்யுங்கள்.",
        "எத்தனை இருக்கின்றன என்று enter செய்யுங்கள்.",
        "Save செய்ய “Add” tap செய்யுங்கள்."
      ]
    },
    "refills-bulk-site": {
      "title": "ஒரே Site-இல் பல extinguisher-களை சேருங்கள்",
      "summary": "ஒவ்வொரு type, location-க்கும் ஒரு row, எல்லாவற்றுக்கும் பொதுவான தேதிகளுடன்.",
      "steps": [
        "“Several at one site” திறங்கள்.",
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "“Last refill date” அல்லது “Install date” தேர்ந்தெடுங்கள்.",
        "Refill interval-ஐ தேர்ந்தெடுங்கள், பொதுவாக 1 வருடம்.",
        "முதல் extinguisher type-ஐ டைப் செய்யுங்கள்.",
        "அடுத்த type-க்கு “Add row” tap செய்யுங்கள்.",
        "எல்லா row-களையும் Save செய்ய “Add” tap செய்யுங்கள்."
      ],
      "tips": [
        "Make, location அடுத்த row-க்கு தானாக வரும், அதனால் குறைவாக டைப் செய்தால் போதும்."
      ]
    },
    "refills-single-serial": {
      "title": "Serial number உடன் ஒரு extinguisher-ஐ சேருங்கள்",
      "summary": "ஒரு unit-ஐ அதன் serial number மூலம் track செய்யுங்கள்.",
      "steps": [
        "“One with a serial number” திறங்கள்.",
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "Extinguisher type-ஐ டைப் செய்யுங்கள்.",
        "Serial number-ஐ enter செய்யுங்கள்.",
        "கடைசி Refill தேதியை enter செய்யுங்கள்.",
        "“Add asset” tap செய்யுங்கள்."
      ]
    },
    "refills-record-one": {
      "title": "ஒரு extinguisher-க்கு Refill-ஐ பதிவு செய்யுங்கள்",
      "summary": "Service-ஐ பதிவு செய்தால் அடுத்த due தேதி முன்னே நகரும்.",
      "steps": [
        "அடுத்த Refill எப்போது due என்று பாருங்கள்.",
        "“Record refill” tap செய்யுங்கள்.",
        "Service செய்த தேதியை enter செய்யுங்கள்.",
        "“Refill”, “Service”, “HPT” அல்லது “Replacement” தேர்ந்தெடுங்கள்.",
        "Charge செய்த தொகை இருந்தால் enter செய்யுங்கள்.",
        "“Record service” tap செய்யுங்கள். அடுத்த due தேதி நகரும்."
      ]
    },
    "refills-last-invoice": {
      "title": "ஒரு Unit எந்த Invoice-ல் Refill ஆனது அல்லது விற்கப்பட்டது என்று பார்ப்பது",
      "summary": "Invoice-லிருந்து வந்த Units Invoice எண்ணையும் தேதியையும் காட்டும்.",
      "steps": [
        "“Last invoice” இந்த Unit கடைசியாக Refill ஆன அல்லது விற்கப்பட்ட Bill-ஐ காட்டும். கிளிக் செய்தால் Invoice திறக்கும்.",
        "Invoice-லிருந்து வந்த History பதிவுகள் அதைச் சொல்லி Invoice-க்கு Link தரும்."
      ],
      "tips": [
        "நினைவூட்டல் Alert மற்றும் E-mail-களிலும் இதே Invoice எண் மற்றும் தேதி இருக்கும்."
      ]
    },
    "refills-history": {
      "title": "Service history-ஐ பாருங்கள்",
      "summary": "இந்த extinguisher-க்கு பதிவான ஒவ்வொரு Refill, test, replacement.",
      "steps": [
        "“Service history” திறங்கள்.",
        "ஒவ்வொரு entry-உம் தேதி, வகை, யார் செய்தார் என்று காட்டும்.",
        "அடுத்த Refill-ஐ book செய்ய “Call customer” tap செய்யுங்கள்."
      ]
    },
    "refills-edit-retire": {
      "title": "Extinguisher-ஐ edit அல்லது retire செய்யுங்கள்",
      "summary": "Interval அல்லது விவரங்களை மாற்றுங்கள், அல்லது scrap ஆன unit-ஐ retire செய்யுங்கள்.",
      "steps": [
        "“Edit asset” திறங்கள்.",
        "தேவைப்பட்டால் Refill interval-ஐ மாற்றுங்கள்.",
        "“Save asset” tap செய்யுங்கள்.",
        "Scrap ஆனதும் “More”-இல் உள்ள “Retire asset”-ஐ பயன்படுத்துங்கள்."
      ]
    },
    "alerts-snooze-close": {
      "title": "Alert-ஐ snooze அல்லது close செய்யுங்கள்",
      "summary": "Record-ஐ திறந்து, alert-ஐ done என mark செய்யுங்கள் அல்லது பிறகுக்கு snooze செய்யுங்கள்.",
      "steps": [
        "ஒவ்வொரு alert-உம் என்ன பிரச்சனை, எப்போது due என்று சொல்லும்.",
        "Record-க்கு போக “Open” tap செய்யுங்கள்.",
        "முடித்ததும் “Mark done” tap செய்யுங்கள்.",
        "இன்று முடியாதா? 1, 3 அல்லது 7 நாட்களுக்கு snooze செய்யுங்கள்.",
        "அதுவரை மறைக்க “3 days” tap செய்யுங்கள்."
      ],
      "tips": [
        "வேலை பதிவு ஆனதும் பெரும்பாலான alert-கள் தானாகவே clear ஆகிவிடும்."
      ]
    },
    "alerts-critical-first": {
      "title": "Critical alert-களை முதலில் கவனியுங்கள்",
      "summary": "மிக அவசரமான alert-களுக்கு, அல்லது ஒரு agent-க்கு மட்டும் Filter செய்யுங்கள்.",
      "steps": [
        "அவசரமானவற்றை பார்க்க “Critical” tap செய்யுங்கள்.",
        "ஒரு வகையை மட்டும் பார்க்க ஒரு agent-ஐ தேர்ந்தெடுங்கள்; டைப் செய்யும்போதே list மாறும்.",
        "List-இல் மேலிருந்து கீழாக வேலை செய்யுங்கள்."
      ]
    },
    "alerts-bulk-done": {
      "title": "பல alert-களை ஒரே நேரத்தில் clear செய்யுங்கள்",
      "summary": "நீங்கள் முடித்த alert-களை tick செய்து ஒன்றாக done என mark செய்யுங்கள்.",
      "steps": [
        "நீங்கள் முடித்த ஒவ்வொரு alert-ஐயும் tick செய்யுங்கள்.",
        "அல்லது “Select all” tick செய்யுங்கள்.",
        "“Mark selected done” tap செய்யுங்கள்."
      ]
    },
    "alerts-reopen": {
      "title": "தவறுதலாக close செய்த alert-ஐ மீண்டும் திறங்கள்",
      "summary": "அதை “Done”-இல் கண்டுபிடித்து திரும்ப கொண்டு வாருங்கள்.",
      "steps": [
        "Close ஆன alert-களை பார்க்க “Done” tap செய்யுங்கள்.",
        "திரும்ப வேண்டிய alert-இல் “Reopen” tap செய்யுங்கள்.",
        "அது மீண்டும் “Open” list-க்கு நகரும்."
      ]
    },
    "agents-understand": {
      "title": "Agents உங்களுக்காக என்ன check செய்கின்றன என்று பாருங்கள்",
      "summary": "ஒவ்வொரு agent-உம் தேதிகள், quantities, தொகைகள் மீதான நிலையான check-களின் தொகுப்பு.",
      "steps": [
        "எல்லா agents-இலும் மிச்சமான மணி நேரங்கள், open alert-கள்.",
        "ஒவ்வொரு card-உம் ஒரு agent என்ன check செய்கிறது என்று சொல்லும்.",
        "“Run history” ஒவ்வொரு run-ஐயும் அது என்ன கண்டுபிடித்தது என்பதையும் காட்டும்."
      ]
    },
    "agents-run-now": {
      "title": "Agents-ஐ இப்போதே run செய்யுங்கள்",
      "summary": "காலை run-க்கு காத்திருக்காமல் alert-களை உடனே refresh செய்யுங்கள்.",
      "steps": [
        "“Run all agents now” tap செய்யுங்கள்.",
        "அல்லது ஒரு agent-இல் “Run now” tap செய்யுங்கள்.",
        "புதிய run history-யின் மேலே வரும்."
      ]
    },
    "agents-tune": {
      "title": "Agent-இன் rule-ஐ மாற்றுங்கள் அல்லது off செய்யுங்கள்",
      "summary": "Alert வருவதற்கு எத்தனை நாள் முன் என்று set செய்யுங்கள், அல்லது agent-ஐ pause செய்யுங்கள்.",
      "steps": [
        "எப்போது alert வர வேண்டும் என்று இந்த எண்கள் முடிவு செய்யும்.",
        "எண்ணை மாற்றிய பின் “Save settings” tap செய்யுங்கள்.",
        "Agent-ஐ pause செய்ய “Turn off” tap செய்யுங்கள்."
      ]
    },
    "settings-approval-rule": {
      "title": "Quote Approval rule-ஐ மாற்றுங்கள்",
      "summary": "எந்த Quotation-கள் அனுப்பப்படும் முன் உங்கள் Approval தேவை என்று முடிவு செய்யுங்கள்.",
      "steps": [
        "“Company and pricing” திறங்கள்.",
        "Quote-களுக்கு எப்போது உங்கள் Approval தேவை என்று தேர்ந்தெடுங்கள்.",
        "Approval தேவைப்படும் minimum margin-ஐ set செய்யுங்கள்.",
        "“Save pricing” tap செய்யுங்கள்."
      ],
      "tips": [
        "“Only below minimum margin” தான் பரிந்துரைக்கப்படுகிறது. Cost-க்கு கீழே விற்ற lines-ஐயும் இது பிடிக்கும்."
      ]
    },
    "settings-pricing-defaults": {
      "title": "Default Markup, GST set செய்யுங்கள்",
      "summary": "புதிய Quotation lines-க்கு எப்படி விலை வைக்கப்படும், quote-கள் எவ்வளவு நாள் valid.",
      "steps": [
        "Cost-க்கு மேல் default Markup-ஐ enter செய்யுங்கள்.",
        "GST rate-ஐ enter செய்யுங்கள்.",
        "Quote எத்தனை நாள் valid என்று enter செய்யுங்கள்.",
        "“Save pricing” tap செய்யுங்கள்."
      ]
    },
    "settings-company-profile": {
      "title": "Company, bank விவரங்களை update செய்யுங்கள்",
      "summary": "இவை Quotation-கள், Invoice-கள், Email-களில் print ஆகும்.",
      "steps": [
        "Company பெயர், address-ஐ சரிபாருங்கள்.",
        "GSTIN-ஐ enter செய்யுங்கள்.",
        "Bank account விவரங்களை enter செய்யுங்கள்.",
        "“Save company profile” tap செய்யுங்கள்."
      ]
    },
    "settings-quote-terms": {
      "title": "Default Quotation terms-ஐ மாற்றுங்கள்",
      "summary": "ஒவ்வொரு புதிய Quotation-உம் இந்த terms-ஐ copy செய்யும்.",
      "steps": [
        "ஒரு line-க்கு ஒரு term எழுதுங்கள்.",
        "பழைய quote-கள் தங்கள் terms-ஐயே வைத்திருக்கும். புதியவை இவற்றை copy செய்யும்.",
        "“Save company profile” tap செய்யுங்கள்."
      ]
    },
    "settings-add-user": {
      "title": "Staff user-ஐ சேருங்கள்",
      "summary": "புதிய team member-க்கு சரியான Role உடன் sign-in கொடுங்கள்.",
      "steps": [
        "“Users” திறங்கள்.",
        "அவர் பெயரை டைப் செய்யுங்கள்.",
        "அவர் sign in செய்யப்போகும் Email-ஐ enter செய்யுங்கள்.",
        "அவர் Role-ஐ தேர்ந்தெடுங்கள், உதாரணமாக “Site Engineer”.",
        "Password உருவாக்க wand-ஐ tap செய்யுங்கள்.",
        "“Add user” tap செய்து, Password-ஐ தனிப்பட்ட முறையில் share செய்யுங்கள்."
      ]
    },
    "settings-change-role": {
      "title": "User-இன் Role-ஐ மாற்றுங்கள்",
      "summary": "ஒருவர் எந்த screens, விலைகளை பார்க்கலாம் என்று Role முடிவு செய்யும்.",
      "steps": [
        "List-இல் அந்த நபரை கண்டுபிடியுங்கள்.",
        "அவருடைய புதிய Role-ஐ தேர்ந்தெடுங்கள்.",
        "“Save role” tap செய்யுங்கள்.",
        "ஒவ்வொரு Role-உம் என்ன செய்யலாம் என்று இங்கே பாருங்கள்."
      ]
    },
    "settings-reset-password": {
      "title": "Password-ஐ reset செய்யுங்கள்",
      "summary": "Login செய்ய முடியாமல் lock ஆனவருக்கு புதிய Password set செய்யுங்கள்.",
      "steps": [
        "அந்த நபருக்கு அருகில் உள்ள “Reset password” tap செய்யுங்கள்.",
        "புதிய Password-ஐ டைப் செய்யுங்கள் அல்லது generate செய்யுங்கள்.",
        "“Set new password” tap செய்து அதை தனிப்பட்ட முறையில் share செய்யுங்கள்."
      ]
    },
    "settings-deactivate-user": {
      "title": "ஒருவர் sign in செய்வதை நிறுத்துங்கள்",
      "summary": "வேலையை விட்டுப் போனவரை deactivate செய்யுங்கள். அவருடைய records அப்படியே இருக்கும்.",
      "steps": [
        "“Deactivate user” tap செய்யுங்கள்.",
        "Confirm செய்ய “Yes, deactivate” tap செய்யுங்கள்.",
        "எப்போது வேண்டுமானாலும் அவரை மீண்டும் activate செய்யலாம்."
      ]
    },
    "settings-system-health": {
      "title": "System சரியாக set up ஆகியிருக்கிறதா என்று பாருங்கள்",
      "summary": "பச்சை tick-கள் என்றால் எல்லாம் ready.",
      "steps": [
        "“System” திறங்கள்.",
        "ஒவ்வொரு line-உம் பச்சை tick காட்ட வேண்டும்.",
        "Record counts எவ்வளவு data சேமிக்கப்பட்டுள்ளது என்று காட்டும்."
      ]
    },
    "settings-system-email": {
      "title": "Email-கள் உண்மையில் போகின்றனவா என்று பாருங்கள்",
      "summary": "Email set up ஆகவில்லையென்றால், reminder-கள் outbox-இல் log மட்டுமே ஆகும்.",
      "steps": [
        "Email “Configured, emails are sent” என்று காட்ட வேண்டும்.",
        "இல்லையென்றால், mail server-ஐ set up செய்ய Sirah Digital-இடம் கேளுங்கள்.",
        "“Emails in outbox” queue ஆன ஒவ்வொரு Email-ஐயும் எண்ணும்."
      ]
    },
    "settings-doc-reader": {
      "title": "Scan மற்றும் photo படிப்பதை on செய்யுங்கள்",
      "summary": "Scan செய்த PDF மற்றும் phone photo-வில் இருந்து staff BOQ, register-களை Import செய்ய Google Gemini key-ஐ சேர்க்கவும்.",
      "steps": [
        "“System” திறங்கள்.",
        "aistudio.google.com-ல் நீங்கள் உருவாக்கிய API key-ஐ paste செய்யுங்கள்.",
        "Sirah Digital வேறு சொல்லாத வரை model-ஐ gemini-2.5-flash என்றே விடுங்கள்.",
        "Google-உடன் சரிபார்க்க “Test key” கிளிக் செய்யுங்கள். இது எந்த document-ஐயும் படிக்காது.",
        "“Save” கிளிக் செய்யுங்கள். இனி scan மற்றும் photo-க்களை படிக்க முடியும்."
      ],
      "tips": [
        "Document-கள் படிப்பதற்காக Google-க்கு அனுப்பப்படும். Key-க்கு சொந்தமான Google account-க்கு page வாரியாக Google கட்டணம் வசூலிக்கும்.",
        "Key-ன் கடைசி 4 எழுத்துகள் மட்டுமே மீண்டும் காட்டப்படும். தற்காலிகமாக நிறுத்த “Read scans and photos” untick செய்யுங்கள்."
      ]
    },
    "settings-audit-record": {
      "title": "Record-ஐ யார் மாற்றினார்கள் என்று பாருங்கள்",
      "summary": "முழு trail-ஐ பார்க்க log-ஐ ஒரு record-க்கு Filter செய்யுங்கள்.",
      "steps": [
        "“Audit log” திறங்கள்.",
        "Record type-ஐ தேர்ந்தெடுங்கள், உதாரணமாக “Quotation”.",
        "Record எண்ணை டைப் செய்யுங்கள்.",
        "ஒவ்வொரு row-உம் யார், என்ன, எப்போது செய்தார்கள் என்று காட்டும்."
      ]
    },
    "settings-audit-user": {
      "title": "ஒருவர் செய்த எல்லாவற்றையும் பாருங்கள்",
      "summary": "Log-ஐ user வாரியாக Filter செய்யுங்கள்.",
      "steps": [
        "அந்த நபரை தேர்ந்தெடுங்கள்.",
        "அவருடைய சமீபத்திய actions முதலில் காட்டப்படும்."
      ]
    },
    "settings-gst-lookup": {
      "title": "GSTIN-இலிருந்து பெயர், Address நிரப்ப",
      "summary": "GST lookup key சேர்த்தால், Tally போல, டைப் செய்த GSTIN பதிவு செய்த பெயரையும் Address-ஐயும் கொண்டுவரும்.",
      "steps": [
        "“System” திறங்கள்.",
        "நீங்கள் Sign up செய்த Service-ஐ தேர்ந்தெடுங்கள்.",
        "அந்த Service-இலிருந்து கிடைத்த API key-ஐ paste செய்யுங்கள்.",
        "சரிபார்க்க “Test key” கிளிக் செய்யுங்கள்.",
        "“Look up GSTIN details” tick செய்து “Save” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "ஒவ்வொரு Lookup-க்கும் Service கட்டணம் வசூலிக்கும். ஒருமுறை பார்த்த GSTIN 30 நாட்கள் வைக்கப்படும், மீண்டும் கட்டணம் இல்லை.",
        "Key-ன் கடைசி 4 எழுத்துகள் மட்டுமே மீண்டும் காட்டப்படும். Lookup தோல்வியடைந்தாலும் Customer அல்லது Supplier சேமிக்கப்படும்."
      ]
    }
  }
};
