import type { HelpTranslations } from "../i18n";

/** Tamil help text for screens/buy-money.ts (same routes and topic ids). Maintainer: Sirah Digital. */
export const taBuyMoney: HelpTranslations = {
  "screens": {
    "/billing/proformas": {
      "title": "Proforma invoices",
      "intro": "Order ஏற்றுக்கொண்ட பின் போடப்படும் Proforma invoice-கள், பெரும்பாலும் Advance வாங்க. இவை Tax invoice அல்ல; Receivables, GST reports, Profit-ல் சேராது, Tally-க்கும் போகாது."
    },
    "/billing/proformas/new": {
      "title": "New proforma invoice",
      "intro": "ஒரு Order-ன் Lines-இலிருந்து Proforma invoice, எப்போதும் முழு Total உடன். முழு மதிப்பையோ அல்லது ஒரு சதவீதத்தை Advance ஆகவோ கேட்கலாம்."
    },
    "/billing/proformas/[id]": {
      "title": "Proforma invoice",
      "intro": "ஒரு Proforma invoice: அதன் Lines, GST உடன் தொகை, அதன் நிலை. Print செய்யலாம், Customer பணம் கொடுத்தால் Advance பதிவு செய்யலாம், பின்னர் Tax invoice-ஐ இணைக்கலாம், அல்லது Cancel செய்யலாம்."
    },
    "/billing/proformas/[id]/print": {
      "title": "Print proforma invoice",
      "intro": "Customer-ன் சொந்த வடிவில், Purchase order போல: Logo, Company, வாங்குபவர், Proforma விவரங்கள், எல்லா Lines, எழுத்தில் தொகை, Sub Total, Tax, Total, Tax table, Advance உடன் Description, UPI ID இருந்தால் UPI QR உடன் Bank details, Customer PO உடன் Terms, Signatory."
    },
    "/billing/invoices/[id]/edit": {
      "title": "Edit invoice",
      "intro": "Issue ஆன Invoice-ன் Lines, Rates, தேதிகள் அல்லது Notes-ஐ மாற்றுங்கள். மாற்றத்தை Owner Approve செய்வார்."
    },
    "/purchase-orders": {
      "title": "Purchase orders",
      "intro": "Vendor-களுக்கு நீங்கள் போடும் Order-கள், பெரும்பாலும் ஒரு Customer order-க்காக. இன்னும் வர வேண்டியது எது, தாமதமானது எது என்று இங்கே பார்க்கலாம்."
    },
    "/purchase-orders/new": {
      "title": "New purchase order",
      "intro": "ஒரு Vendor-இடம் Material Order செய்யுங்கள். Rate-கள் இந்த Vendor-இன் கடைசி விலையிலிருந்து வரும்; அவரிடம் இதுவரை வாங்கவில்லை என்றால் latest cost-இலிருந்து வரும்."
    },
    "/purchase-orders/[id]": {
      "title": "Purchase order",
      "intro": "ஒரு Vendor PO: அதன் lines, இதுவரை வந்து சேர்ந்தது, அதற்கு எதிராக போட்ட Supplier bill-கள்."
    },
    "/purchase-orders/[id]/edit": {
      "title": "Edit draft PO",
      "intro": "Purchase order இன்னும் Draft-ஆக இருக்கும்போதே அதை மாற்றலாம்."
    },
    "/purchase-orders/[id]/print": {
      "title": "Print purchase order",
      "intro": "Vendor பார்க்கும் அதே வடிவில் PO, Print செய்ய அல்லது PDF-ஆக Save செய்ய தயார்."
    },
    "/purchases": {
      "title": "Purchase invoices",
      "intro": "Supplier bill-கள். ஒரு Bill-ஐ Post செய்தால் Item-இன் latest விலை, Vendor rate-கள், Stock எல்லாம் update ஆகும்."
    },
    "/purchases/new": {
      "title": "New purchase invoice",
      "intro": "Supplier bill-ஐ print-ல் இருப்பது போலவே அப்படியே Enter செய்யுங்கள். Post செய்தால் விலைகள், Vendor rate-கள், Stock update ஆகும்."
    },
    "/purchases/[id]": {
      "title": "Purchase invoice",
      "intro": "ஒரு Supplier bill: அதன் lines, விலை மாற்றங்கள், கொடுத்த Payment-கள், இன்னும் கொடுக்க வேண்டிய Balance."
    },
    "/purchases/[id]/edit": {
      "title": "Edit purchase invoice",
      "intro": "Supplier bill இன்னும் Draft-ஆக இருக்கும்போதே அதை சரி செய்யலாம்."
    },
    "/vendors": {
      "title": "Vendors",
      "intro": "உங்கள் Supplier பட்டியல்: யார் எந்த System சப்ளை செய்கிறார்கள், நாம் அவர்களுக்கு எவ்வளவு தர வேண்டும், கடைசியாக எப்போது வாங்கினோம்."
    },
    "/vendors/new": {
      "title": "New vendor",
      "intro": "ஒரு Supplier-ஐ அவருடைய GSTIN, Contact, Payment terms உடன் சேருங்கள்."
    },
    "/vendors/[id]/edit": {
      "title": "Edit vendor",
      "intro": "ஒரு Supplier-இன் Contact, GSTIN, Payment terms அல்லது System-களை update செய்யுங்கள்."
    },
    "/vendors/[id]": {
      "title": "Vendor",
      "intro": "ஒரு Supplier: அவர் சப்ளை செய்யும் Item-கள் கடைசி Rate-களுடன், மற்றவர்களோடு ஒப்பீடு, அவருடைய Bill-கள்."
    },
    "/items": {
      "title": "Item and price master",
      "intro": "ஒவ்வொரு Item-உம் அதன் latest வாங்கும் விலை (cost), பரிந்துரைக்கப்பட்ட விற்பனை Rate உடன். Cost, Post செய்த Supplier bill-களிலிருந்து வருகிறது."
    },
    "/items/new": {
      "title": "New item",
      "intro": "Quotation-களிலும் Supplier bill-களிலும் தேர்ந்தெடுக்க வசதியாக Master-ல் ஒரு Item-ஐ சேருங்கள்."
    },
    "/items/[id]/edit": {
      "title": "Edit item",
      "intro": "ஒரு Item-இன் விவரங்கள், Markup, Reorder level அல்லது விலை நடத்தையை மாற்றுங்கள்."
    },
    "/items/[id]": {
      "title": "Item",
      "intro": "ஒரு Item: அதன் latest cost, விலை வரலாறு, Vendor ஒப்பீடு, Customer வாரியான விற்பனை Rate-கள்."
    },
    "/stock": {
      "title": "Stock",
      "intro": "Post செய்த Purchase-கள், Site-களுக்கு Issue, Return-கள், Adjustment-கள் மூலம் Store Stock, Reservation-களுடன்."
    },
    "/stock/[itemId]": {
      "title": "Stock ledger",
      "intro": "ஒரு Item-இன் Stock: உள்ளே வந்த, வெளியே போன ஒவ்வொரு Movement, Reservation-கள், Issue, Return, Adjust செய்வதற்கான Form-கள்."
    },
    "/billing": {
      "title": "Billing and outstanding",
      "intro": "Customer-கள் நமக்கு தர வேண்டிய பணம், நாம் Vendor-களுக்கு தர வேண்டிய பணம், Ageing உடன், இந்த மாத Collection-களும்."
    },
    "/billing/invoices": {
      "title": "Sales invoices",
      "intro": "நீங்கள் போட்ட Tax invoice-கள், இன்னும் Outstanding எவ்வளவு, அனுப்பிய Reminder-கள் உடன்."
    },
    "/billing/invoices/new": {
      "title": "New tax invoice",
      "intro": "GST Tax invoice போடுங்கள். ஒரு Order-இலிருந்து போட்டால், Delivery ஆனதை வைத்து lines, Quantity தானாக நிரம்பும்."
    },
    "/billing/invoices/[id]": {
      "title": "Sales invoice",
      "intro": "ஒரு Tax invoice: அதன் lines, Payment-கள், Credit-கள், Customer-க்கு அனுப்பிய Reminder-கள்."
    },
    "/billing/invoices/[id]/print": {
      "title": "Print tax invoice",
      "intro": "Customer பார்க்கும் அதே வடிவில் Tax invoice, Print செய்ய அல்லது PDF-ஆக Save செய்ய தயார்."
    },
    "/billing/invoices/cash-bill": {
      "title": "New cash bill",
      "intro": "ஒரு Refill போன்ற சிறிய வேலைகளுக்கு GST இல்லாத விரைவான Bill. முன்பணமாக அல்லது Service முடிந்ததும் பணம் பெறலாம். இதற்கு தனி Number series உண்டு, மற்ற Bill போலவே Receivables, Reports-ல் சேரும்."
    },
    "/billing/invoices/[id]/cash-bill": {
      "title": "Print cash bill",
      "intro": "LBE-யின் சொந்த Cash bill வடிவில் Bill, Print செய்ய அல்லது PDF-ஆக Save செய்ய தயார். GST இல்லாத எந்த Bill-ஐயும் இப்படி Print செய்யலாம்."
    },
    "/billing/receipts/[paymentId]": {
      "title": "Payment receipt",
      "intro": "Customer-இடமிருந்து வந்த பணத்துக்கு Print செய்யக்கூடிய Receipt, Advance-களும் சேர்த்து."
    },
    "/billing/advances": {
      "title": "Advances",
      "intro": "Invoice போடும் முன்பே வந்த பணம், உதாரணமாக Customer PO-க்கு எதிராக வரும் 50% Advance."
    },
    "/billing/receivables": {
      "title": "Customer outstanding",
      "intro": "ஒவ்வொரு Customer-உம் தர வேண்டியது, Due date தாண்டிய நாட்கள் வாரியாக. Net due என்பது Credit note-களையும் பயன்படுத்தாத Advance-களையும் கழித்த தொகை."
    },
    "/billing/receivables/[customerId]": {
      "title": "Customer statement",
      "intro": "ஒரு Customer-இன் Statement of account: Invoice-கள், Payment-கள், Credit-கள், Running balance உடன்."
    },
    "/billing/payables": {
      "title": "Vendor outstanding",
      "intro": "இன்னும் Balance கொடுக்க வேண்டிய, Post செய்த Supplier bill-கள், Due date தாண்டிய நாட்கள் வாரியாக."
    },
    "/billing/payments": {
      "title": "Payments",
      "intro": "Customer-களிடமிருந்து வந்த ஒவ்வொரு Receipt-உம், Vendor-களுக்கு கொடுத்த ஒவ்வொரு Payment-உம், ஒரே பட்டியலில்."
    },
    "/reports": {
      "title": "Reports and profit",
      "intro": "ஒவ்வொரு விற்பனையிலும் எவ்வளவு சம்பாதித்தீர்கள்: மாதம் வாரியாக, Order வாரியாக, Project வாரியாக, Item வாரியாக."
    },
    "/emails": {
      "title": "Email outbox",
      "intro": "CRM அனுப்பும் ஒவ்வொரு E-mail-உம்: Payment reminder-கள், Statement-கள், Agent notice-கள்."
    },
    "/emails/[id]": {
      "title": "E-mail",
      "intro": "பெறுபவர் பார்க்கும் அதே வடிவில் ஒரு E-mail, யாருக்கு, எப்போது போனது என்பதுடன்."
    }
  },
  "topics": {
    "proforma-raise": {
      "title": "Advance-க்காக Proforma invoice போட",
      "summary": "ஏற்றுக்கொண்ட Order-இலிருந்து எல்லா Lines, முழு Total உடன் Proforma போட்டு, 30% Advance (அல்லது முழு மதிப்பு) கேளுங்கள்.",
      "steps": [
        "Orders and delivery-ல் Order-ஐ திறந்து Proforma invoice click செய்யுங்கள்.",
        "Advance (Order-ன் சதவீதம்) அல்லது முழு மதிப்பைத் தேர்ந்தெடுங்கள்.",
        "Advance சதவீதத்தை type செய்யுங்கள், உதாரணமாக 30. Customer அதற்கு GST கொடுத்தால் மட்டும் Add GST to the advance tick செய்யுங்கள்.",
        "வேண்டாத Line-ஐ untick செய்து, Quantity, Rate, GST rate-ஐ சரிபாருங்கள்.",
        "Raise proforma invoice click செய்து, அதன் Page-இலிருந்து Print செய்யுங்கள்."
      ],
      "tips": [
        "Proforma-வில் எப்போதும் எல்லா Lines, Sub total, Tax, Total இருக்கும். Advance Description பெட்டியில் Print ஆகும், உதாரணமாக: Advance payment as per the PO, 30% of payment: Rs 3,26,985.",
        "அந்த வரி வர Description-ஐ காலியாக விடுங்கள், அல்லது உங்கள் சொந்த வரியை type செய்யுங்கள். Customer PO எண் Terms and Conditions-ல் Print ஆகும்.",
        "Sales, Operations Order-ன் Proformas tab-இலிருந்து Proforma-வை திறந்து Print செய்யலாம்."
      ]
    },
    "proforma-find": {
      "title": "ஒரு Proforma invoice-ஐ தேட",
      "summary": "Proforma எண், Customer, Order அல்லது PO மூலம் தேடுங்கள், Status வாரியாக Filter செய்யுங்கள்.",
      "steps": [
        "பணமோ Invoice-ஓ இன்னும் வராத Proforma-களைப் பார்க்க Issued தேர்ந்தெடுங்கள்.",
        "Proforma எண், Customer, Order அல்லது PO எண்ணை type செய்யுங்கள்.",
        "திறக்க ஒரு Proforma-வை click செய்யுங்கள்."
      ]
    },
    "proforma-form": {
      "title": "Proforma invoice-ஐ நிரப்ப",
      "summary": "எதைக் கேட்பது என்று தேர்ந்தெடுத்து, Lines-ஐ சரிபார்த்து Save செய்யுங்கள்.",
      "steps": [
        "Proforma date-ஐ சரிபாருங்கள்; Valid until விருப்பமானது.",
        "Advance சதவீதம் அல்லது முழு மதிப்பைத் தேர்ந்தெடுங்கள். Description காலியாக இருந்தால் Advance வரி தானாக வரும்.",
        "வேண்டாத Lines-ஐ untick செய்து Rate-களை சரிபாருங்கள்.",
        "Raise proforma invoice click செய்யுங்கள்."
      ]
    },
    "proforma-advance": {
      "title": "Proforma-க்கு வந்த Advance-ஐ பதிவு செய்ய",
      "summary": "Customer பணம் கொடுத்ததும், கேட்ட Advance தொகையும் Proforma எண்ணும் ஏற்கனவே நிரப்பிய நிலையில் Advance-ஐ பதிவு செய்யுங்கள்.",
      "steps": [
        "Proforma-வை Print செய்து Customer-க்கு அனுப்புங்கள்.",
        "பணம் வந்ததும் Record advance received click செய்யுங்கள்.",
        "தொகையை சரிபார்த்து, UTR அல்லது Cheque எண்ணைச் சேர்த்து Record advance click செய்யுங்கள்.",
        "Tax invoice போட்டதும், Invoice page-ல் Advance-ஐ Apply செய்யுங்கள்."
      ],
      "tips": [
        "Tax invoice போட்ட பின், Tax invoice raised-ல் அதைத் தேர்ந்தெடுத்து Mark converted click செய்யுங்கள்."
      ]
    },
    "proforma-cancel": {
      "title": "Proforma invoice-ஐ Cancel செய்ய",
      "summary": "இனி தேவையில்லாத Proforma-வை காரணத்துடன் Cancel செய்யுங்கள்.",
      "steps": [
        "ஏன் Cancel என்று type செய்யுங்கள், உதாரணமாக Customer PO-வை மாற்றினார்.",
        "Cancel proforma click செய்து, பின் Yes, cancel it click செய்யுங்கள்."
      ],
      "tips": [
        "எண் List-ல் Cancelled ஆக இருக்கும், காரணம் Audit log-ல் சேமிக்கப்படும்."
      ]
    },
    "proforma-print": {
      "title": "Proforma invoice Print செய்ய",
      "summary": "Proforma-வை சரிபார்த்து Print செய்யுங்கள் அல்லது PDF-ஆக Save செய்யுங்கள்.",
      "steps": [
        "வாங்குபவர், PO எண், தேதியை சரிபாருங்கள்.",
        "Lines, Total-கள், Description-ல் உள்ள Advance-ஐ சரிபாருங்கள்.",
        "மேலே வலதுபுறம் Print or save PDF click செய்யுங்கள்."
      ]
    },
    "invoices-next-refill-date": {
      "title": "Extinguisher-களுக்கு அடுத்த Refill தேதியை அமைப்பது",
      "summary": "Refill மற்றும் புதிய Extinguisher Lines Refill tracker-ல் சேரும், அதனால் அடுத்த Refill-க்கு முன் Customer-க்கு நினைவூட்டல் போகும்.",
      "steps": [
        "Refilling Item அல்லது புதிய Fire extinguisher-ஐ தேர்வு செய்யுங்கள்.",
        "“Next refill date” Invoice தேதியிலிருந்து ஒரு வருடம் கழித்து தானாக வரும். மாற்றலாம் அல்லது அப்படியே விடலாம்.",
        "Invoice-ஐ Issue செய்யுங்கள். அந்த Due தேதியுடன் Units Refill tracker-ல் Refill ஆகும் அல்லது சேரும்."
      ],
      "tips": [
        "இந்த தேதி கட்டாயம் இல்லை. காலியாக விட்டால் Invoice தேதியிலிருந்து 12 மாதங்கள்.",
        "Cash bill மற்றும் Invoice edit-லும் இதே Field உண்டு. Invoice-ஐ Cancel செய்தால் மாற்றம் திரும்பப் பெறப்படும்."
      ]
    },
    "invoices-refill-tracker": {
      "title": "இந்த Invoice எந்த Extinguisher-களை Refill செய்தது அல்லது சேர்த்தது என்று பார்ப்பது",
      "summary": "Refill tracker Card Units-ஐயும் அவற்றின் அடுத்த Refill தேதியையும் காட்டும்.",
      "steps": [
        "எத்தனை Units Refill ஆனது அல்லது சேர்ந்தது, அடுத்த Refill எப்போது என்று பாருங்கள். ஒரு Unit-ஐ கிளிக் செய்தால் அது திறக்கும்.",
        "Due தேதிக்கு முன் இந்த Invoice எண்ணுடன் Customer-க்கு நினைவூட்டல் E-mail போகும், Sales-க்கு அழைக்க Alert வரும்."
      ],
      "tips": [
        "Tracker-ல் இல்லாத Units Invoice-லிருந்து சேர்க்கப்படும், Location “From invoice” மற்றும் எண்ணுடன்.",
        "Walk-in Cash bill-ல் வாங்கியவரின் பெயர், Phone Unit-ல் இருக்கும், ஏனெனில் அவருக்கு E-mail நினைவூட்டல் அனுப்ப முடியாது.",
        "Tally-லிருந்து வந்த Invoice-கள் Tracker-ஐ மாற்றாது."
      ]
    },
    "invoices-early-request": {
      "title": "முழு Delivery-க்கு முன் Invoice போட Owner-இடம் கேட்பது",
      "summary": "Order-ன் ஒரு பகுதி இன்னும் Delivery ஆகவில்லை என்றால், இப்போது Bill போடலாமா என்று Owner முடிவு செய்வார்.",
      "steps": [
        "எவ்வளவு Delivery ஆனது, மீதி எவ்வளவு என்று பக்கம் காட்டும்.",
        "இப்போதே ஏன் Bill போட வேண்டும் என்று டைப் செய்யுங்கள்.",
        "“Ask the owner” கிளிக் செய்யுங்கள். அவர் முடிவு செய்ததும் Bell-ல் குறிப்பு வரும்."
      ]
    },
    "invoices-edit": {
      "title": "Invoice-ஐ Edit, Cancel அல்லது Delete செய்வது",
      "summary": "Issue ஆன Invoice-ல் மாற்றம் செய்ய Owner-ன் Approval தேவை.",
      "steps": [
        "“Ask to edit” கிளிக் செய்யுங்கள் (Owner-க்கு “Edit invoice” தெரியும்).",
        "காத்திருக்கும் மாற்றம் முன்பும் பின்பும் இங்கே தெரியும். Owner Approve செய்வார் அல்லது அப்படியே வைப்பார்.",
        "“Cancel or delete” Invoice-ஐ Cancelled என்று குறிக்கும். GST எண்களில் இடைவெளி வரக்கூடாது என்பதால் அதன் Number அப்படியே இருக்கும்."
      ],
      "tips": [
        "Payment, Advance அல்லது Credit note சேர்ந்த Invoice-ஐ Edit செய்ய முடியாது. அதற்கு பதில் Credit note போடுங்கள்.",
        "Tally-ல் இருந்து வந்த Invoice-களை Tally-லேயே சரி செய்யுங்கள்."
      ]
    },
    "invoices-change-customer": {
      "title": "Invoice-ஐ சரியான Customer-க்கு மாற்ற",
      "summary": "தவறான Customer-க்கு போட்ட Invoice-ஐ, இரண்டாவது Invoice போடாமல் Owner சரி செய்வார்.",
      "steps": [
        "“Change customer” கிளிக் செய்யுங்கள்.",
        "சரியான Customer-ஐ தேர்வு செய்து, ஏன் என்று டைப் செய்யுங்கள். Number, Lines, Total மாறாது; GST புதிய Customer-ன் State-ஐ பின்பற்றும்."
      ],
      "tips": [
        "Payment, Advance அல்லது Credit note சேர்ந்த பின், Tally-ல் உள்ளபோது, அல்லது Customer order-ல் உள்ள Invoice-க்கு இது கிடைக்காது."
      ]
    },
    "invoices-duplicate-check": {
      "title": "இது மீண்டும் போட்ட Invoice ஆக இருக்கலாம் என்று CRM சொன்னால்",
      "summary": "அதே Customer-க்கு அதே தொகையில் இரண்டாவது Invoice, அல்லது சில நிமிடங்களில் வேறு Customer-க்கு போட்டதை CRM நிறுத்தும்.",
      "steps": [
        "கடந்த 7 நாட்களில் அதே Customer அல்லது Order-க்கு அதே தொகையில் Invoice இருந்தால் Issue நின்றுவிடும்.",
        "அது சொல்லும் Invoice-ஐ திறந்து பாருங்கள். அதே Bill என்றால் மீண்டும் Issue செய்யாதீர்கள்.",
        "உண்மையிலேயே தனி Bill என்றால் “This is a separate invoice” டிக் செய்து மீண்டும் Issue செய்யுங்கள்."
      ],
      "tips": [
        "சில நிமிடங்களுக்கு முன் தவறான Customer-க்கு போட்டீர்களா? புதிதாக போடாமல், அதில் “Change customer” செய்ய Owner-இடம் சொல்லுங்கள்."
      ]
    },
    "invoices-edit-save": {
      "title": "Issue ஆன Invoice-ஐ மாற்றுவது",
      "summary": "Rate, Quantity, தேதி அல்லது Note-ஐ சரி செய்து Approval-க்கு அனுப்புங்கள்.",
      "steps": [
        "தேதிகள், Notes மற்றும் Lines-ஐ மாற்றுங்கள்.",
        "ஏன் மாற்ற வேண்டும் என்று டைப் செய்யுங்கள்.",
        "“Send to the owner” கிளிக் செய்யுங்கள். Owner உறுதிப்படுத்தியதும் உடனே Save ஆகும்."
      ]
    },
    "reports-expenses": {
      "title": "Project, Order, AMC அல்லது Service call வாரியாக செலவுகள்",
      "summary": "Approve ஆன மற்றும் காத்திருக்கும் Voucher-கள், எதற்கு சேர்க்கப்பட்டன மற்றும் Category வாரியாக.",
      "steps": [
        "“Expenses by cost” திறங்கள்.",
        "ஒரு காலத்தை தேர்வு செய்யுங்கள் அல்லது தேதிகளை டைப் செய்யுங்கள்.",
        "எதை பார்க்க வேண்டும் என்று தேர்வு செய்யுங்கள்: Projects, Orders, AMC, Service calls அல்லது Overhead.",
        "Pending தொகைகள் காட்டப்படும், ஆனால் கணக்கில் சேராது. அதே பட்டியலுக்கு “Download Excel”."
      ]
    },
    "purchase-orders-list-overdue": {
      "title": "தாமதமான Vendor delivery-களை கண்டுபிடிக்க",
      "summary": "எந்த PO-கள் Expected date தாண்டிவிட்டன, எவ்வளவு வந்து சேர்ந்தது என்று பாருங்கள்.",
      "steps": [
        "தாமதமான PO-களை பார்க்க “Overdue deliveries”-ஐ கிளிக் செய்யுங்கள்.",
        "Open, Draft, Received இடையே மாற இந்த Pill-களை பயன்படுத்துங்கள்.",
        "ஒவ்வொரு PO-விலும் எவ்வளவு வந்து சேர்ந்தது என்று Bar காட்டும்.",
        "விவரங்களுடன் Vendor-க்கு Phone செய்ய ஒரு PO-வை Open செய்யுங்கள்."
      ],
      "tips": [
        "Supplier bill Post செய்த பிறகுதான் Received quantity கூடும்."
      ]
    },
    "purchase-orders-list-search": {
      "title": "Vendor அல்லது Customer order வைத்து PO-வை கண்டுபிடிக்க",
      "summary": "PO number, Vendor பெயர் அல்லது அது எந்த Customer order-க்காக என்பதை வைத்து Search செய்யுங்கள்.",
      "steps": [
        "PO number, Vendor அல்லது Customer order-ஐ டைப் செய்யுங்கள்; டைப் செய்யும்போதே பட்டியல் update ஆகும்.",
        "அல்லது ஒரு Vendor-ஐ தேர்ந்தெடுத்தால் அவருடைய PO-கள் மட்டும் தெரியும்.",
        "PO number-ஐ கிளிக் செய்து Open செய்யுங்கள்."
      ]
    },
    "purchase-orders-list-new": {
      "title": "Vendor-க்கு புதிய PO போட",
      "summary": "Stock-க்காக அல்லது ஒரு Site-க்காக Purchase order தொடங்குங்கள்.",
      "steps": [
        "தொடங்க “New PO”-ஐ கிளிக் செய்யுங்கள்.",
        "யாரிடம் வாங்குகிறீர்களோ அந்த Vendor-ஐ தேர்ந்தெடுங்கள்.",
        "Item master-ல் Search செய்து ஒவ்வொரு line-ஐயும் சேருங்கள்.",
        "Rate-கள் முடிவாகும் வரை Draft-ஆக Save செய்யுங்கள்."
      ]
    },
    "purchase-orders-create": {
      "title": "Vendor-க்கு PO போட",
      "summary": "Vendor-ஐ தேர்ந்தெடுத்து, Item-களை சேர்த்து, Rate-களை சரிபார்த்து PO-வை Save செய்யுங்கள்.",
      "steps": [
        "Vendor-ஐ தேர்ந்தெடுங்கள். அவருடைய கடைசி விலையிலிருந்து Rate-கள் நிரம்பும்.",
        "Material எப்போது வரும் என்று எதிர்பார்க்கிறீர்களோ அந்த தேதியை போடுங்கள்.",
        "Material ஒரு Site-க்கு என்றால் Project-ஐ தேர்ந்தெடுங்கள்.",
        "ஒரு line சேர்க்க Item code, பெயர் அல்லது Size-ஐ டைப் செய்யுங்கள்.",
        "ஒவ்வொரு line-லும் Quantity, ஒப்புக்கொண்ட Rate-ஐ போடுங்கள்.",
        "GST சேர்த்த PO total-ஐ சரிபாருங்கள்.",
        "Vendor-க்கு PO கிடைத்ததும் Save செய்து Sent என்று Mark செய்யுங்கள்."
      ],
      "tips": [
        "Rate இன்னும் உறுதியாகவில்லையா? “Save draft”-ஐ கிளிக் செய்து பிறகு அனுப்புங்கள்."
      ]
    },
    "purchase-orders-from-order": {
      "title": "Customer order-இலிருந்து Vendor PO போட",
      "summary": "Customer Order செய்த lines-ஐ மீண்டும் டைப் செய்யாமலே வாங்குங்கள்.",
      "steps": [
        "Customer order-ல் “Create vendor PO”-ஐ கிளிக் செய்யுங்கள்.",
        "Customer order இந்த PO-வுடன் Link ஆகும்.",
        "இன்னும் வாங்க வேண்டிய lines அவற்றின் Quantity உடன் வரும்.",
        "Vendor-ஐ தேர்ந்தெடுத்து ஒவ்வொரு Rate-ஐயும் சரிபாருங்கள்.",
        "Save செய்து Sent என்று Mark செய்யுங்கள். Order lines “ordered” என்று காட்டும்."
      ],
      "tips": [
        "வேறு Vendor-இடம் வாங்கப் போகும் lines-ஐ நீக்கிவிட்டு, அவற்றுக்கு இரண்டாவது PO போடுங்கள்."
      ]
    },
    "purchase-orders-send": {
      "title": "Draft PO-வை Vendor-க்கு அனுப்ப",
      "summary": "Draft-ஐ சரிபார்த்து, Vendor-க்காக Print செய்து, Sent என்று Mark செய்யுங்கள்.",
      "steps": [
        "Item-கள், Quantity, Rate-களை சரிபாருங்கள்.",
        "ஏதாவது மாற்ற வேண்டும் என்றால் “Edit”-ஐ கிளிக் செய்யுங்கள்.",
        "Vendor-க்கு PO அனுப்ப “Print”-ஐ கிளிக் செய்யுங்கள்.",
        "பிறகு “Mark as sent”-ஐ கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "PO அனுப்பிய பிறகுதான் Supplier bill போட முடியும்."
      ]
    },
    "purchase-orders-receive": {
      "title": "ஒரு PO-வில் என்ன வந்திருக்கிறது என்று பார்க்க",
      "summary": "ஒவ்வொரு line-லும் Received quantity, ஏற்கனவே Enter செய்த Bill-களை பாருங்கள்.",
      "steps": [
        "PO மதிப்பு, Received சதவீதம், Expected date-ஐ பாருங்கள்.",
        "ஒவ்வொரு line-லும் எவ்வளவு வந்தது, எவ்வளவு மீதி என்று காட்டும்.",
        "இந்த PO-க்கு எதிராக Enter செய்த Supplier bill-கள் இங்கே பட்டியலாக இருக்கும்."
      ]
    },
    "purchase-orders-bill": {
      "title": "ஒரு PO-க்கான Supplier bill-ஐ Enter செய்ய",
      "summary": "Quantity தானாக நிரம்ப, Purchase invoice-ஐ PO-விலிருந்தே தொடங்குங்கள்.",
      "steps": [
        "ஒவ்வொரு line-லும் இன்னும் என்ன வர வேண்டும் என்று பாருங்கள்.",
        "Bill வந்ததும் “Create purchase invoice”-ஐ கிளிக் செய்யுங்கள்.",
        "Quantity-களை Bill-உடன் பொருத்தி, பிறகு Post செய்யுங்கள்."
      ],
      "tips": [
        "Bill-ஐ Post செய்தால் PO received quantity, Item விலைகள், Stock update ஆகும்."
      ]
    },
    "purchase-orders-close": {
      "title": "Balance தேவையில்லாதபோது PO-வை Close செய்ய",
      "summary": "Vendor அனுப்பப் போகாத Material-க்காக காத்திருப்பதை நிறுத்துங்கள்.",
      "steps": [
        "மேலே வலது பக்கம் உள்ள மூன்று புள்ளி பட்டனை கிளிக் செய்யுங்கள்.",
        "Balance ஏன் தேவையில்லை என்று டைப் செய்யுங்கள்.",
        "“Close PO”-ஐ கிளிக் செய்து Confirm செய்யுங்கள்."
      ],
      "tips": [
        "PO-க்கு எதிராக ஏற்கனவே போட்ட Bill-கள் அப்படியே இருக்கும்."
      ]
    },
    "purchase-orders-edit": {
      "title": "அனுப்பும் முன் Draft PO-வை மாற்ற",
      "summary": "Draft-ல் Vendor, Quantity, Rate அல்லது Terms-ஐ update செய்யுங்கள்.",
      "steps": [
        "தேவைப்பட்டால் Vendor-ஐ இங்கே மாற்றுங்கள்.",
        "Lines-ல் Quantity அல்லது Rate-களை மாற்றுங்கள்.",
        "PO-வில் Print ஆகும் Terms-ஐ சரிபாருங்கள்.",
        "மாற்றங்களை வைத்துக்கொள்ள “Save draft”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "purchase-orders-edit-link": {
      "title": "PO-வை Customer order அல்லது Site-உடன் Link செய்ய",
      "summary": "PO எந்த Customer order அல்லது Project-க்காக வாங்குகிறதோ அதனுடன் இணையுங்கள்.",
      "steps": [
        "இந்த Material எந்த Customer order-க்கு என்று தேர்ந்தெடுங்கள்.",
        "Site-க்கு போகிறது என்றால் Project-ஐ தேர்ந்தெடுங்கள்.",
        "“Save draft”-ஐ கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Store Stock-க்காக வாங்கும்போது இரண்டையும் காலியாக விடுங்கள்."
      ]
    },
    "purchase-orders-print": {
      "title": "PO-வை Print செய்ய அல்லது PDF-ஆக Save செய்ய",
      "summary": "Print ஆன PO-வை சரிபார்த்து Vendor-க்கு அனுப்புங்கள்.",
      "steps": [
        "Item-கள், HSN, Quantity, Rate-களை சரிபாருங்கள்.",
        "GST பிரித்து காட்டப்படும், Total எழுத்திலும் இருக்கும்.",
        "உங்கள் Standard terms கீழே Print ஆகும்.",
        "மேலே வலது பக்கம் “Print or save PDF”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "purchase-orders-print-check": {
      "title": "Vendor பார்க்கும் முன் Rate, GST-ஐ சரிபார்க்க",
      "summary": "PO அனுப்பும் முன் தவறான Rate அல்லது GST-ஐ கண்டுபிடியுங்கள்.",
      "steps": [
        "ஒவ்வொரு Rate-ஐயும் GST சதவீதத்தையும் சரிபாருங்கள்.",
        "PO total-ஐ சரிபாருங்கள்.",
        "தவறா? திரும்பிப் போய் அனுப்பும் முன் Draft-ஐ Edit செய்யுங்கள்."
      ]
    },
    "purchases-list-drafts": {
      "title": "Draft-ல் விட்ட Bill-களை Post செய்ய",
      "summary": "Draft bill-களை கண்டுபிடித்து Post செய்யுங்கள், அப்போதுதான் விலைகளும் Stock-உம் update ஆகும்.",
      "steps": [
        "Post செய்யாத Bill-களை பார்க்க “Drafts to post”-ஐ கிளிக் செய்யுங்கள்.",
        "ஒரு Draft bill-ஐ Open செய்யுங்கள்.",
        "சரிபார்த்து, பிறகு “Post invoice”-ஐ கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Bill Post செய்த பிறகுதான் Quotation-களில் விலைகள் update ஆகும்."
      ]
    },
    "purchases-list-dues": {
      "title": "Supplier-களுக்கு நாம் எவ்வளவு தர வேண்டும் என்று பார்க்க",
      "summary": "கொடுக்காத, Overdue ஆன Supplier bill-களை பாருங்கள்.",
      "steps": [
        "Supplier-களுக்கு இன்னும் கொடுக்க வேண்டிய மொத்தம் இதுதான்.",
        "Due date தாண்டிய Bill-களை பார்க்க “Overdue”-ஐ கிளிக் செய்யுங்கள்.",
        "“Outstanding” Column ஒவ்வொரு Bill-இன் Balance-ஐ காட்டும்."
      ]
    },
    "purchases-list-search": {
      "title": "ஒரு Supplier bill-ஐ கண்டுபிடிக்க",
      "summary": "Bill number அல்லது Vendor வைத்து Search செய்யுங்கள், அல்லது Project, தேதி வைத்து Filter செய்யுங்கள்.",
      "steps": [
        "Bill number அல்லது Vendor பெயரை டைப் செய்யுங்கள்; டைப் செய்யும்போதே பட்டியல் update ஆகும்.",
        "அல்லது பட்டியலிலிருந்து ஒரு Vendor-ஐ தேர்ந்தெடுங்கள்.",
        "Draft, Unpaid, Paid Bill-களை பார்க்க Pill-களை பயன்படுத்துங்கள்.",
        "Bill number-ஐ கிளிக் செய்து Open செய்யுங்கள்."
      ]
    },
    "purchases-enter-bill": {
      "title": "Supplier bill-ஐ Enter செய்ய",
      "summary": "Vendor-இன் Invoice வந்தவுடனே அதை line by line டைப் செய்யுங்கள்.",
      "steps": [
        "Bill-ல் உள்ள Vendor-ஐ தேர்ந்தெடுங்கள்.",
        "Supplier-இன் Invoice number-ஐ print-ல் உள்ளபடியே டைப் செய்யுங்கள்.",
        "Invoice date-ஐ போடுங்கள். Due date தானாக நிரம்பும்.",
        "Site material என்றால் Project-ஐ தேர்ந்தெடுங்கள், Stock என்றால் விட்டுவிடுங்கள்.",
        "ஒவ்வொரு Item-ஐயும் Code, பெயர், Size அல்லது Make வைத்து Search செய்யுங்கள்.",
        "Quantity, GST-க்கு முந்தைய Rate, GST சதவீதம் போடுங்கள்.",
        "Total, காகித Bill-உடன் பொருந்துகிறதா என்று சரிபாருங்கள்."
      ],
      "tips": [
        "Make முக்கியம். அதே Item வேறு Brand என்றால் அது வேறு Item."
      ]
    },
    "purchases-post-bill": {
      "title": "விலைகள் update ஆக Supplier bill-ஐ Post செய்ய",
      "summary": "Rate-களை சரிபார்த்து Post செய்யுங்கள், அப்போது Quotation-கள் புதிய விலையை பயன்படுத்தும்.",
      "steps": [
        "கடைசி விலையை விட 5% அதிகமோ குறைவோ உள்ள Rate-கள் மஞ்சள் நிறமாகும்.",
        "இன்னும் உறுதியில்லையா? Draft-ஆக Save செய்து பிறகு சரிபாருங்கள்.",
        "பொருந்தியதும் “Save and post”-ஐ கிளிக் செய்யுங்கள்.",
        "Post செய்தால் விலைகள், Vendor rate-கள், Stock update ஆகும். இதை Undo செய்ய முடியாது."
      ]
    },
    "purchases-post-draft": {
      "title": "Draft bill-ஐ சரிபார்த்து Post செய்ய",
      "summary": "விலை மாற்றங்களை பார்த்துவிட்டு Bill-ஐ Post செய்யுங்கள்.",
      "steps": [
        "ஒவ்வொரு line-ஐயும் காகித Bill-உடன் ஒப்பிட்டு பாருங்கள்.",
        "“Change” கடைசி Purchase விலையிலிருந்து எவ்வளவு ஏறியது என்று காட்டும்.",
        "தவறை சரி செய்ய “Edit”-ஐ கிளிக் செய்யுங்கள்.",
        "“Post invoice”-ஐ கிளிக் செய்து Confirm செய்யுங்கள்."
      ]
    },
    "purchases-pay-vendor": {
      "title": "Supplier-க்கு கொடுத்த Payment-ஐ பதிவு செய்ய",
      "summary": "இந்த Bill-க்கு எதிராக Bank அல்லது Cheque Payment-ஐ குறித்து வையுங்கள்.",
      "steps": [
        "Outstanding தொகையையும் Due date-ஐயும் சரிபாருங்கள்.",
        "“Record payment”-ஐ கிளிக் செய்யுங்கள்.",
        "முழு Balance தானாக நிரம்பும். பகுதி Payment என்றால் அதை மாற்றுங்கள்.",
        "எப்படி கொடுத்தீர்கள் என்று தேர்ந்தெடுங்கள்.",
        "UTR அல்லது Cheque number-ஐ டைப் செய்யுங்கள்.",
        "Save செய்ய “Record payment”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "purchases-return-vendor": {
      "title": "Supplier-க்கு பொருட்களை திருப்பி அனுப்ப",
      "summary": "இந்த Bill-இலிருந்து Vendor return, Debit note தொடங்குங்கள்.",
      "steps": [
        "திருப்பி அனுப்பும் Item-ஐ கண்டுபிடியுங்கள்.",
        "“Return to vendor”-ஐ கிளிக் செய்யுங்கள்.",
        "திரும்பப் போகும் Quantity-ஐ போட்டு Debit note-ஐ Save செய்யுங்கள்."
      ]
    },
    "purchases-edit-draft": {
      "title": "Post செய்யும் முன் Draft bill-ஐ சரி செய்ய",
      "summary": "Bill number, lines அல்லது Rate-களை சரி செய்து, பிறகு Post செய்யுங்கள்.",
      "steps": [
        "தேவைப்பட்டால் Invoice number-ஐ சரி செய்யுங்கள்.",
        "Lines-ல் Quantity, Rate அல்லது GST-ஐ சரி செய்யுங்கள்.",
        "Total, காகித Bill-உடன் பொருந்துகிறதா என்று சரிபாருங்கள்.",
        "சரியாக இருந்தால் “Save and post”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "purchases-edit-project": {
      "title": "Draft bill-ஐ ஒரு Project site-க்கு Book செய்ய",
      "summary": "Material-ஐ Store Stock-க்கு பதிலாக ஒரு Project-க்கு Charge செய்யுங்கள்.",
      "steps": [
        "Material எந்த Project-க்கு போனதோ அதை தேர்ந்தெடுங்கள்.",
        "Payment-க்கான Due date-ஐ சரிபாருங்கள்.",
        "“Save draft” அல்லது “Save and post”-ஐ கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Project தேர்ந்தெடுத்திருந்தால், Post செய்யும்போதே Material நேராக அந்த Site-க்கு Issue ஆகும்."
      ]
    },
    "vendors-find-for-system": {
      "title": "ஒரு System-க்கான Supplier-களை கண்டுபிடிக்க",
      "summary": "Hydrant, Alarm அல்லது மற்ற System-களை சப்ளை செய்யும் Vendor-களின் பட்டியல்.",
      "steps": [
        "ஒரு System-ஐ தேர்ந்தெடுங்கள்; டைப் செய்யும்போதே பட்டியல் update ஆகும்.",
        "அல்லது பெயர், ஊர் அல்லது GSTIN வைத்து Search செய்யுங்கள்.",
        "ஒரு Vendor-ஐ கிளிக் செய்து அவருடைய Item-கள், Rate-களை பாருங்கள்."
      ]
    },
    "vendors-see-dues": {
      "title": "எந்த Vendor-களுக்கு நாம் தர வேண்டும் என்று பார்க்க",
      "summary": "Debit note-களுக்கு பிறகு ஒவ்வொரு Supplier-க்கும் Due ஆன Bill-களை பாருங்கள்.",
      "steps": [
        "இன்னும் Due ஆக உள்ள Supplier bill-களின் மொத்தம் இதுதான்.",
        "“Net due” என்பது Return-களுக்கான Debit note-களை கழித்த பிறகு உள்ள தொகை.",
        "ஒரு Vendor-ஐ Open செய்து அவருடைய கொடுக்காத Bill-களை பாருங்கள்."
      ]
    },
    "vendors-add": {
      "title": "புதிய Supplier-ஐ சேர்க்க",
      "summary": "அவருடைய முதல் Bill-ஐ Enter செய்யும் முன் Vendor-ஐ உருவாக்குங்கள்.",
      "steps": [
        "“New vendor”-ஐ கிளிக் செய்யுங்கள்.",
        "அவருடைய Invoice-ல் print ஆனபடியே பெயரை டைப் செய்யுங்கள்.",
        "அவருடைய 15 எழுத்து GSTIN-ஐ போடுங்கள்.",
        "“Create vendor”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "vendors-create": {
      "title": "புதிய Supplier-ஐ சேர்க்க",
      "summary": "Vendor விவரங்களை அவருடைய Invoice-ல் print ஆனபடியே போடுங்கள்.",
      "steps": [
        "Vendor பெயரை அவருடைய Invoice-ல் உள்ளபடியே டைப் செய்யுங்கள்.",
        "அவருடைய GSTIN-ஐ போடுங்கள், உதாரணமாக 33ABCDE1234F1Z7.",
        "Credit days போடுங்கள். Bill due date-கள் இதை வைத்தே வரும்.",
        "அவர் சப்ளை செய்யும் System-களை Tick செய்யுங்கள்.",
        "“Create vendor”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "vendors-create-terms": {
      "title": "ஒரு Supplier-க்கு Credit days அமைக்க",
      "summary": "Vendor அனுமதிக்கும் காலத்துடன் Bill due date-கள் பொருந்துவதை உறுதி செய்யுங்கள்.",
      "steps": [
        "Credit days எண்ணிக்கையை டைப் செய்யுங்கள்.",
        "இந்த Vendor-இன் Bill-கள் இத்தனை நாட்களுக்கு பிறகு Due ஆகும்.",
        "“Create vendor”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "vendors-edit": {
      "title": "Supplier விவரங்களை update செய்ய",
      "summary": "Payment terms-ஐ மாற்றுங்கள் அல்லது Vendor-ஐ Inactive என்று Mark செய்யுங்கள்.",
      "steps": [
        "Credit days-ஐ இங்கே மாற்றுங்கள்.",
        "அவர் சப்ளை செய்யும் System-களை update செய்யுங்கள்.",
        "இந்த Vendor-ஐ இனி பயன்படுத்த வேண்டாம் என்றால் “Active”-ஐ Untick செய்யுங்கள்.",
        "“Save changes”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "vendors-edit-gstin": {
      "title": "Vendor-இன் பெயர் அல்லது GSTIN-ஐ சரி செய்ய",
      "summary": "Vendor-இன் Invoice-உடன் பொருந்தும்படி விவரங்களை சரி செய்யுங்கள்.",
      "steps": [
        "அவருடைய Invoice-ல் print ஆனபடியே பெயரை சரி செய்யுங்கள்.",
        "GSTIN-இன் 15 எழுத்துகளையும் சரிபாருங்கள்.",
        "“Save changes”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "vendors-compare-prices": {
      "title": "இந்த Vendor விலை குறைவா என்று பார்க்க",
      "summary": "இந்த Vendor-இன் கடைசி Rate-களை அதே Item-களின் மற்ற Supplier-களுடன் ஒப்பிடுங்கள்.",
      "steps": [
        "பூஜ்யத்துக்கு கீழே என்றால், சராசரியாக மற்ற Vendor-களை விட விலை குறைவு.",
        "“Items supplied”-ஐ Open செய்யுங்கள்.",
        "ஒவ்வொரு Item-ஐயும் வேறு இடத்தில் உள்ள சிறந்த Rate-உடன் ஒப்பிட்டு பாருங்கள்."
      ]
    },
    "vendors-quoted-rate": {
      "title": "Vendor Quote செய்த Rate-ஐ Save செய்ய",
      "summary": "Quote செய்த Rate-ஐ பதிவு செய்யுங்கள் அல்லது புதிய Item-ஐ இந்த Vendor-உடன் Link செய்யுங்கள்.",
      "steps": [
        "அவர் எந்த Item-க்கு Quote செய்தாரோ அதை தேர்ந்தெடுங்கள்.",
        "GST-க்கு முந்தைய Quote rate-ஐ டைப் செய்யுங்கள்.",
        "“Save rate”-ஐ கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Post செய்த Bill-களிலிருந்து வரும் Rate-கள் தானாகவே update ஆகும். இதை Quote-களுக்கு மட்டும் பயன்படுத்துங்கள்."
      ]
    },
    "vendors-categories": {
      "title": "Vendor supply செய்யும் Category-களை அமைக்க",
      "summary": "GI pipe போன்ற முழு Group-ஐ சேருங்கள்; அதிலுள்ள ஒவ்வொரு Item-ம் வாங்கும்போது இந்த Vendor-ஐ பரிந்துரைக்கும்.",
      "steps": [
        "Category-களையும் ஒவ்வொன்றிலும் எத்தனை Item-கள் உள்ளன என்பதையும் பாருங்கள்.",
        "Item group, BOQ category அல்லது System-ஐ தேர்ந்தெடுங்கள்.",
        "“Add category”-ஐ கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "பின்னர் Purchase advisor அந்த Item-களுக்கு இந்த Vendor-ஐ, Rate உள்ள Vendor-களுக்கு அடுத்து காட்டும்."
      ]
    },
    "vendors-price-list": {
      "title": "Vendor-இன் Price list-ஐ Upload செய்ய",
      "summary": "Excel Price list-இலிருந்து பல Rate-களை ஒரே நேரத்தில் Save செய்யுங்கள்.",
      "steps": [
        "“Upload price list”-ஐ Open செய்யுங்கள்.",
        "இந்த Vendor-இன் Item-களுடன் Template-ஐ Download செய்யுங்கள்.",
        "நிரப்பிய Excel file-ஐ தேர்ந்தெடுங்கள்.",
        "“Check file”-ஐ கிளிக் செய்து, Save செய்யும் முன் Match ஆன, ஆகாத Row-களை சரிபாருங்கள்."
      ],
      "tips": [
        "Row-கள் Item code மூலம், இல்லையெனில் சரியான Description மூலம் Match ஆகும். Match ஆகாத Row-கள் Save ஆகாது."
      ]
    },
    "vendors-unpaid-bills": {
      "title": "இந்த Vendor-இன் கொடுக்காத Bill-களை பார்க்க",
      "summary": "இந்த Supplier-க்கு நாம் எவ்வளவு தர வேண்டும், எது Overdue என்று பாருங்கள்.",
      "steps": [
        "இந்த Vendor-க்கு நாம் இன்னும் தர வேண்டியது இதுதான்.",
        "“Purchase invoices”-ஐ Open செய்யுங்கள்.",
        "Overdue ஆன Due date-கள் சிவப்பில் தெரியும்."
      ]
    },
    "vendors-new-bill": {
      "title": "இந்த Vendor-இன் Bill-ஐ Enter செய்ய",
      "summary": "இந்த Vendor ஏற்கனவே தேர்ந்தெடுக்கப்பட்ட நிலையில் Purchase invoice தொடங்குங்கள்.",
      "steps": [
        "“New purchase invoice”-ஐ கிளிக் செய்யுங்கள்.",
        "Supplier-இன் Bill number-ஐ print-ல் உள்ளபடியே டைப் செய்யுங்கள்.",
        "Bill-ல் உள்ள ஒவ்வொரு Item-ஐயும் சேருங்கள்."
      ]
    },
    "items-find-price": {
      "title": "ஒரு Item-இன் latest விலையை பார்க்க",
      "summary": "Latest வாங்கும் விலை, அது எங்கிருந்து வந்தது, விற்பனை Rate-ஐ பாருங்கள்.",
      "steps": [
        "Item, Size அல்லது Make-ஐ டைப் செய்யுங்கள்; டைப் செய்யும்போதே பட்டியல் update ஆகும்.",
        "“Latest cost” கடைசியாக Post செய்த Supplier bill-இலிருந்து வருகிறது.",
        "“Age” அந்த விலை எவ்வளவு பழையது என்று காட்டும்.",
        "“Suggested sell” என்பது Cost உடன் Item markup சேர்த்தது.",
        "முழு விலை வரலாற்றை பார்க்க Code-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "items-find-item": {
      "title": "ஒரு Item-ஐயும் அதன் விற்பனை Rate-ஐயும் கண்டுபிடிக்க",
      "summary": "Item-இன் Size, Make, பரிந்துரை Rate-க்கு Master-ல் Search செய்யுங்கள்.",
      "steps": [
        "Code, பெயர், Size அல்லது Make-ஐ டைப் செய்யுங்கள்; டைப் செய்யும்போதே பட்டியல் update ஆகும்.",
        "இதுதான் பரிந்துரைக்கப்பட்ட விற்பனை Rate.",
        "Item-ஐ Open செய்ய Code-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "items-stale-prices": {
      "title": "பழைய விலை உள்ள Item-களை கண்டுபிடிக்க",
      "summary": "கடைசி Purchase விலை பழையதாகிவிட்ட Item-களின் பட்டியல்.",
      "steps": [
        "“Stale prices only”-ஐ கிளிக் செய்யுங்கள்.",
        "சிவப்பு என்றால் Pipe போன்ற அடிக்கடி விலை மாறும் Item 7 நாளுக்கு மேல் பழையது.",
        "இந்த Item-களை Quote செய்யும் முன் Supplier-க்கு Phone செய்யுங்கள்."
      ]
    },
    "items-price-matrix": {
      "title": "Pipe size வாரியாக Price master-ஐ பார்க்க",
      "summary": "Print செய்த Price list போலவே, Group மற்றும் NB size வாரியாக Rate-களை பாருங்கள்.",
      "steps": [
        "“Price master (size matrix)”-ஐ Open செய்யுங்கள்.",
        "வாங்கும் விலைக்கும் விற்பனை Rate-க்கும் இடையே மாறுங்கள்.",
        "Row-கள் Group-கள், Column-கள் NB size-கள். ஒரு Rate-ஐ கிளிக் செய்யுங்கள்.",
        "ஒரு Copy-க்கு “Download Excel”-ஐ கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "சாய்வு எழுத்தில் (Italic) உள்ள Rate-கள், இதுவரை வாங்காத Item-களின் List price."
      ]
    },
    "items-create": {
      "title": "Master-ல் புதிய Item சேர்க்க",
      "summary": "Size, Make, GST, Markup உடன் ஒரு Item உருவாக்குங்கள்.",
      "steps": [
        "HS-PGI-150 போல ஒரு தனித்த Code கொடுங்கள்.",
        "Pipe GI போல Group-ஐ தேர்ந்தெடுங்கள்.",
        "Pipe size-களை 150NB போல NB-ல் எழுதுங்கள்.",
        "Make-ஐ போடுங்கள். ஒவ்வொரு Brand-உம் தனி Item.",
        "விற்பனை Rate-க்கான Default markup-ஐ போடுங்கள்.",
        "“Save item”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "items-create-pricing": {
      "title": "GST, List price, Reorder level அமைக்க",
      "summary": "புதிய Item-க்கு ஆரம்ப விலையும் Reorder point-உம் கொடுங்கள்.",
      "steps": [
        "GST சதவீதத்தை சரிபாருங்கள்.",
        "முதல் Bill Post ஆகும் வரை ஒரு List price போடுங்கள்.",
        "Low stock alert-க்கான Stock level-ஐ போடுங்கள்.",
        "Pipe போன்ற வேகமாக விலை மாறும் Item-களுக்கு Tick செய்யுங்கள்.",
        "“Save item”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "items-edit": {
      "title": "Markup அல்லது Reorder level-ஐ மாற்ற",
      "summary": "Item-க்கு எப்படி விலை வைப்பது, எப்போது Reorder செய்வது என்பதை update செய்யுங்கள்.",
      "steps": [
        "Default markup சதவீதத்தை மாற்றுங்கள்.",
        "Low stock alert வர வேண்டிய Stock level-ஐ போடுங்கள்.",
        "அடிக்கடி விலை மாறும் Item-களுக்கு இதை Tick செய்யுங்கள்.",
        "“Save changes”-ஐ கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "List price-ஐ மாற்ற, Item page-ல் “Update list price”-ஐ பயன்படுத்துங்கள்."
      ]
    },
    "items-edit-details": {
      "title": "Item-இன் பெயர், Size அல்லது Make-ஐ சரி செய்ய",
      "summary": "Quotation-களும் Bill-களும் சரியான Item-ஐ எடுக்கும்படி விவரங்களை சரி செய்யுங்கள்.",
      "steps": [
        "Item பெயரை சரி செய்யுங்கள்.",
        "Matrix-ல் தெரிய, Pipe size-களுக்கு NB பயன்படுத்துங்கள்.",
        "Make அல்லது Brand-ஐ சரிபாருங்கள்.",
        "“Save changes”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "items-price-history": {
      "title": "Item-இன் விலை வரலாறு, சிறந்த Supplier-ஐ பார்க்க",
      "summary": "Rate எப்படி மாறியது, எந்த Vendor விலை குறைவு என்று பாருங்கள்.",
      "steps": [
        "“Purchase prices”-ஐ Open செய்யுங்கள்.",
        "ஒவ்வொரு புள்ளியும் ஒரு Post செய்த Supplier bill.",
        "விலை குறைவான Vendor குறிக்கப்பட்டிருக்கும்.",
        "ஒவ்வொரு Purchase-உம் தேதி, Vendor, Rate, மாற்றம் உடன்."
      ]
    },
    "items-customer-prices": {
      "title": "ஒரு Customer கடந்த முறை என்ன விலை கொடுத்தார் என்று பார்க்க",
      "summary": "ஒவ்வொரு Customer-க்கும் கடைசியாக Quote செய்த, விற்ற Rate-ஐ பாருங்கள்.",
      "steps": [
        "Suggested sell, கடைசி Sale rate-ஐ பாருங்கள்.",
        "“Selling prices”-ஐ Open செய்யுங்கள்.",
        "ஒவ்வொரு Customer-க்கும் கடைசியாக Quote செய்த, விற்ற Rate."
      ]
    },
    "items-update-list-price": {
      "title": "List price-ஐ update செய்ய",
      "summary": "இதுவரை வாங்காத Item-க்கு List price வையுங்கள்.",
      "steps": [
        "முதலில் Latest cost-ஐ சரிபாருங்கள்.",
        "புதிய List price-ஐ டைப் செய்யுங்கள்.",
        "“Update list price”-ஐ கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Supplier bill ஒன்று Latest cost-ஐ அமைக்கும் வரை மட்டுமே List price பயன்படும்."
      ]
    },
    "stock-low": {
      "title": "எது குறைந்து வருகிறது என்று பார்க்க",
      "summary": "Reorder level-இல் அல்லது அதற்கு கீழே உள்ள Item-களின் பட்டியல்.",
      "steps": [
        "Reorder செய்ய வேண்டிய Item-களை பார்க்க “Low stock”-ஐ கிளிக் செய்யுங்கள்.",
        "“Available” என்பது கையில் உள்ளதிலிருந்து Reserve செய்ததை கழித்தது.",
        "எந்த Item-களை Reorder செய்ய வேண்டும் என்று Purchase-க்கு சொல்லுங்கள்."
      ]
    },
    "stock-find": {
      "title": "ஒரு Item-இன் Stock-ஐ பார்க்க",
      "summary": "ஒரு Item-ஐ கண்டுபிடித்து கையில் எவ்வளவு, Free-ஆக எவ்வளவு என்று பாருங்கள்.",
      "steps": [
        "Item code, பெயர் அல்லது Size-ஐ டைப் செய்யுங்கள்; டைப் செய்யும்போதே பட்டியல் update ஆகும்.",
        "“Available” என்பது நீங்கள் இன்னும் Issue செய்யக்கூடியது.",
        "ஒரு Item-ஐ கிளிக் செய்து அதன் Ledger-ஐ Open செய்யுங்கள்.",
        "“Download Excel” இந்த Stock பட்டியலை ஒரு Report-ஆக தரும்."
      ]
    },
    "stock-reservations": {
      "title": "Customer-களுக்காக வைத்திருக்கும் Stock-ஐ பார்க்க",
      "summary": "Customer-கள், Order-கள், Project-களுக்கான Reservation-களை பாருங்கள்.",
      "steps": [
        "“Allocations”-ஐ Open செய்யுங்கள்.",
        "Reserved, Released, Consumed, All இடையே மாறுங்கள்.",
        "ஒவ்வொரு Quantity-உம் யாருக்காக வைக்கப்பட்டுள்ளது என்று பாருங்கள்."
      ]
    },
    "stock-opening": {
      "title": "ஒரு Item-க்கு Opening stock சேர்க்க",
      "summary": "இதுவரை Stock இல்லாத Item-ஐ கண்டுபிடித்து அதன் Opening quantity-ஐ பதிவு செய்யுங்கள்.",
      "steps": [
        "“Include items never stocked”-ஐ கிளிக் செய்யுங்கள்.",
        "Item-ஐ Open செய்யுங்கள்.",
        "“Opening stock”-ஐ தேர்ந்தெடுத்து Quantity-ஐ போடுங்கள்."
      ]
    },
    "stock-issue": {
      "title": "Project-க்கு Material Issue செய்ய",
      "summary": "Store-இலிருந்து Stock-ஐ ஒரு Site-க்கு அனுப்புங்கள்.",
      "steps": [
        "“Issue to project”-ஐ கிளிக் செய்யுங்கள்.",
        "Project-ஐ தேர்ந்தெடுங்கள்.",
        "Site-க்கு போகும் Quantity-ஐ டைப் செய்யுங்கள்.",
        "Save செய்ய “Issue to project”-ஐ கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Material, Latest cost-இல் Project-க்கு Charge ஆகும்."
      ]
    },
    "stock-return": {
      "title": "Site-இலிருந்து Material-ஐ திரும்ப எடுக்க",
      "summary": "Project-இலிருந்து பயன்படுத்தாத Material-ஐ Store-க்கு Return செய்யுங்கள்.",
      "steps": [
        "Material-ஐ திருப்பும் Project-ஐ தேர்ந்தெடுங்கள்.",
        "திரும்ப வரும் Quantity-ஐ டைப் செய்யுங்கள்.",
        "“Record return”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "stock-adjust": {
      "title": "Physical count-க்கு பிறகு Stock-ஐ சரி செய்ய",
      "summary": "காரணத்துடன் Stock-ஐ கூட்டுங்கள் அல்லது குறையுங்கள்.",
      "steps": [
        "“Adjustment”-ஐ தேர்ந்தெடுங்கள்.",
        "வித்தியாசத்தை டைப் செய்யுங்கள். குறைக்க Minus பயன்படுத்துங்கள்.",
        "காரணத்தை எழுதுங்கள், உதாரணமாக Physical count.",
        "“Record adjustment”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "stock-reserve": {
      "title": "Customer order-க்காக Stock-ஐ Reserve செய்ய",
      "summary": "Stock வேறு எங்கும் Issue ஆகாமல் இருக்க அதை ஒதுக்கி வையுங்கள்.",
      "steps": [
        "ஒதுக்கி வைக்க வேண்டிய Quantity-ஐ டைப் செய்யுங்கள்.",
        "அது எந்த Sales order-க்காக என்று தேர்ந்தெடுங்கள்.",
        "“Reserve stock”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "stock-ledger": {
      "title": "Movements ledger-ஐ படிக்க",
      "summary": "ஒவ்வொரு Receipt, Issue, Return, Adjustment-ஐயும் Running balance உடன் பாருங்கள்.",
      "steps": [
        "On hand, Reserved, Available ஒரே பார்வையில்.",
        "ஒவ்வொரு Row-உம் ஒரு Movement, அதற்கு பிறகு உள்ள Balance உடன்.",
        "என்ன Reserve ஆகியுள்ளது என்று பார்க்க “Allocations”-ஐ Open செய்யுங்கள்."
      ]
    },
    "billing-morning-check": {
      "title": "யார் நமக்கு பணம் தர வேண்டும் என்று பார்க்க",
      "summary": "காலையில் Receivables, Overdue தொகைகள், Due ஆகும் Bill-களை ஒரு விரைவுப் பார்வை.",
      "steps": [
        "Balance உள்ள Customer-கள், எவ்வளவு தாமதம் என்பதன்படி பிரித்து.",
        "Due date தாண்டிய கொடுக்காத Invoice-களை பார்க்க “Overdue”-ஐ கிளிக் செய்யுங்கள்.",
        "நாம் Vendor-களுக்கு தர வேண்டியது, காலம் வாரியாக.",
        "இந்த வாரம் கொடுக்க வேண்டிய Vendor bill-கள்."
      ]
    },
    "billing-export": {
      "title": "Outstanding-ஐ Excel-ஆக Download செய்ய",
      "summary": "Receivables அல்லது Payables-ஐ Spreadsheet-ஆக பெறுங்கள்.",
      "steps": [
        "Customer receivables-ஐ Download செய்ய கிளிக் செய்யுங்கள்.",
        "Vendor payables இந்த Card-ல் உள்ளன.",
        "Vendor payables-க்கு “Download Excel”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "billing-move-around": {
      "title": "Billing பகுதியில் சுற்றி வர",
      "summary": "Invoice-கள், Payment-கள், Advance-களுக்கு போக Tab-களை பயன்படுத்துங்கள்.",
      "steps": [
        "Tax invoice போட “New invoice”-ஐ கிளிக் செய்யுங்கள்.",
        "Invoice-க்கு முன்பே பணம் வந்தால் “Record advance”-ஐ கிளிக் செய்யுங்கள்.",
        "“Receivables” ஒவ்வொரு Customer-இன் Outstanding-ஐயும் பட்டியலிடும்.",
        "“Payments” ஒவ்வொரு Receipt-ஐயும் Vendor payment-ஐயும் பட்டியலிடும்."
      ]
    },
    "billing-invoices-by-date": {
      "title": "ஒரு நாள் அல்லது ஒரு காலத்துக்கான Invoice-களை பார்க்க",
      "summary": "இன்றைய Invoice-கள், இந்த வாரம், இந்த மாதம், அல்லது நீங்கள் தேர்ந்தெடுக்கும் எந்த தேதிகளுக்கும், Total உடன்.",
      "steps": [
        "“Today”, “Yesterday”, “This week”, “This month” அல்லது “Last month”-ஐ கிளிக் செய்யுங்கள்.",
        "அல்லது From, To தேதி டைப் செய்யுங்கள்; டைப் செய்யும்போதே பட்டியல் update ஆகும். ஒரு நாளுக்கு மட்டும் என்றால் இரண்டிலும் அதே தேதியை போடுங்கள்.",
        "அந்த காலத்தில் எவ்வளவு Invoice ஆனது, எவ்வளவு வந்தது, இன்னும் எவ்வளவு Due என்று Total-கள் காட்டும்.",
        "“Download Excel” அதே பட்டியலை Taxable value, GST, Total-களுடன் தரும்.",
        "Filter-களுக்கு கீழே “Excel” அல்லது “PDF” இந்த காலத்தின் Invoice-களை Download செய்யும். PDF, Print அல்லது Save செய்ய ஒரு பக்கத்தை திறக்கும்."
      ]
    },
    "billing-bill-without-gst": {
      "title": "GST இல்லாத Bill போட (Bill of supply)",
      "summary": "Exempt அல்லது GST இல்லாத விற்பனைக்கு: GST இல்லாத Bill, அதற்கென தனி LBE/BOS number series, “Bill of supply” என்று Print ஆகும்.",
      "steps": [
        "“Bill type”-ல் “Without GST”-ஐ தேர்ந்தெடுங்கள். GST Column மறையும், ஒவ்வொரு line-உம் 0%-ல் இருக்கும்.",
        "வழக்கம் போல lines, தொகைகளை சேருங்கள்.",
        "Total என்பது GST இல்லாத Bill total. Save செய்தால் LBE/BOS number கிடைக்கும்."
      ]
    },
    "billing-gst-reports": {
      "title": "GST Report-கள்: GST உடன், GST இல்லாமல்",
      "summary": "Sales register, Receivables, வந்த Payment-கள், மாதாந்திர Summary, GST உடன், GST இல்லாமல் என்று பிரித்து.",
      "steps": [
        "இது இந்த Financial year-இல் Open ஆகும். வேறு காலத்தை தேர்ந்தெடுங்கள், அல்லது From, To தேதி டைப் செய்யுங்கள்.",
        "இரண்டு பக்கமும், அல்லது GST உள்ள Bill-கள் மட்டும், அல்லது GST இல்லாத Bill-கள் மட்டும் காட்டலாம்.",
        "“Download Excel” நான்கு Report-களையும் ஒரே File-ல் தனித்தனி Sheet-களாக தரும்."
      ]
    },
    "billing-invoices-overdue": {
      "title": "Overdue Invoice-களை கண்டுபிடிக்க",
      "summary": "Follow-up செய்ய, Due date தாண்டிய Invoice-களின் பட்டியல்.",
      "steps": [
        "“Overdue”-ஐ கிளிக் செய்யுங்கள்.",
        "“Outstanding” என்பது Customer இன்னும் தர வேண்டியது.",
        "Payment பதிவு செய்ய அல்லது Reminder அனுப்ப ஒரு Invoice-ஐ Open செய்யுங்கள்."
      ]
    },
    "billing-invoices-customer": {
      "title": "ஒரு Customer-இன் Invoice-களை பார்க்க",
      "summary": "ஒரே ஒரு Customer-க்கான Invoice-களை Filter செய்யுங்கள்.",
      "steps": [
        "Customer-ஐ தேர்ந்தெடுங்கள்; டைப் செய்யும்போதே பட்டியல் update ஆகும்.",
        "அல்லது Invoice number அல்லது Customer PO வைத்து Search செய்யுங்கள்.",
        "முழு Statement-க்கு Customer பெயரை கிளிக் செய்யுங்கள்."
      ]
    },
    "billing-invoices-new": {
      "title": "புதிய Tax invoice போட",
      "summary": "Order-உடன் Link இல்லாத Manual invoice தொடங்குங்கள்.",
      "steps": [
        "“New invoice”-ஐ கிளிக் செய்யுங்கள்.",
        "யாருக்கு Bill போடுகிறீர்களோ அந்த Customer-ஐ தேர்ந்தெடுங்கள்.",
        "Quantity, Rate, GST உடன் lines-ஐ சேருங்கள்."
      ],
      "tips": [
        "Delivery ஆன Order-க்கு Bill போட, அதற்கு பதிலாக Order page-இலிருந்து தொடங்குங்கள்."
      ]
    },
    "billing-create-invoice": {
      "title": "Manual Tax invoice போட",
      "summary": "Item-கள் அல்லது Transport போன்ற சேவைகளுக்கு Customer-க்கு Bill போடுங்கள்.",
      "steps": [
        "Customer-ஐ தேர்ந்தெடுங்கள். அவருடைய Credit days இங்கே தெரியும்.",
        "Invoice date-ஐ சரிபாருங்கள்.",
        "அவருடைய Credit days-ஐ பயன்படுத்த Due date-ஐ காலியாக விடுங்கள்.",
        "Item code அல்லது Transport போன்ற Free text-ஐ டைப் செய்யுங்கள்.",
        "மேலும் lines-க்கு “Add line”-ஐ கிளிக் செய்யுங்கள்.",
        "Taxable value, GST, Total-ஐ சரிபாருங்கள்.",
        "“Issue invoice”-ஐ கிளிக் செய்து Confirm செய்யுங்கள்."
      ],
      "tips": [
        "Delivery ஆன Order-க்கு Bill போடுகிறீர்களா? Quantity தானாக நிரம்ப, Order-ஐ Open செய்து அதன் Invoice பட்டனை பயன்படுத்துங்கள்."
      ]
    },
    "billing-create-invoice-extra": {
      "title": "Transport அல்லது மற்ற Charge-களை சேர்க்க",
      "summary": "Item master-ல் இல்லாத ஒரு Charge-க்கு Bill போடுங்கள்.",
      "steps": [
        "“Add line”-ஐ கிளிக் செய்யுங்கள்.",
        "Transport என்று டைப் செய்து, பிறகு தொகையும் GST-உம் போடுங்கள்.",
        "புதிய Total-ஐ சரிபாருங்கள்."
      ]
    },
    "billing-record-payment": {
      "title": "Customer Payment-ஐ பதிவு செய்ய",
      "summary": "இந்த Invoice-க்கு எதிராக வந்த பணத்தை குறித்து வையுங்கள்.",
      "steps": [
        "Outstanding தொகையை சரிபாருங்கள்.",
        "“Record payment”-ஐ கிளிக் செய்யுங்கள்.",
        "Balance தானாக நிரம்பும். பகுதி Payment என்றால் அதை மாற்றுங்கள்.",
        "Bank, UPI, Cheque அல்லது Cash-ஐ தேர்ந்தெடுங்கள்.",
        "UTR அல்லது Cheque number-ஐ டைப் செய்யுங்கள்.",
        "Save செய்ய “Record payment”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "billing-apply-advance": {
      "title": "இந்த Invoice-க்கு Advance-ஐ Apply செய்ய",
      "summary": "Customer முன்பே கொடுத்த பணத்தை வைத்து இந்த Invoice-ஐ Settle செய்யுங்கள்.",
      "steps": [
        "பயன்படுத்த வேண்டிய Advance-ஐ தேர்ந்தெடுங்கள்.",
        "Apply செய்ய வேண்டிய தொகையை சரிபாருங்கள்.",
        "“Apply advance”-ஐ கிளிக் செய்யுங்கள்.",
        "Advance இப்போது Payments and credits-ன் கீழ் தெரியும்."
      ],
      "tips": [
        "இந்த Customer-இடம் பயன்படுத்தாத Advance இருந்தால் மட்டுமே “Apply advance” தெரியும்."
      ]
    },
    "billing-send-reminder": {
      "title": "Payment reminder அனுப்ப",
      "summary": "Customer-க்கு Reminder E-mail அனுப்புங்கள், முன்பு அனுப்பியவற்றையும் பாருங்கள்.",
      "steps": [
        "ஏற்கனவே எத்தனை Reminder போயிருக்கின்றன என்று பாருங்கள்.",
        "“Send reminder”-ஐ கிளிக் செய்து Confirm செய்யுங்கள்.",
        "என்ன அனுப்பப்பட்டது என்று பார்க்க “E-mails”-ஐ Open செய்யுங்கள்.",
        "இந்த Invoice-க்கான ஒவ்வொரு Reminder-உம் இங்கே பட்டியலாக இருக்கும்."
      ]
    },
    "billing-print-invoice": {
      "title": "Tax invoice-ஐ Print செய்ய",
      "summary": "Print செய்யக்கூடிய Invoice-ஐ Open செய்து PDF-ஆக Save செய்யுங்கள்.",
      "steps": [
        "“Print tax invoice”-ஐ கிளிக் செய்யுங்கள்.",
        "GST பிரிவும் Total-உம் சரிபாருங்கள்.",
        "மேலே வலது பக்கம் “Print or save PDF”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "billing-invoice-return": {
      "title": "இந்த Invoice-ல் திரும்ப வந்த பொருட்களை பதிவு செய்ய",
      "summary": "Customer return, Credit note தொடங்குங்கள்.",
      "steps": [
        "Invoice total-ஐயும் Balance-ஐயும் சரிபாருங்கள்.",
        "“Record return”-ஐ கிளிக் செய்யுங்கள்.",
        "என்ன திரும்ப வந்தது என்று போட்டு Credit note-ஐ Save செய்யுங்கள்."
      ]
    },
    "billing-invoice-print": {
      "title": "Invoice-ஐ Print செய்ய அல்லது PDF-ஆக Save செய்ய",
      "summary": "Invoice-ஐ சரிபார்த்து Print செய்யுங்கள்.",
      "steps": [
        "Lines, HSN, Taxable value-ஐ சரிபாருங்கள்.",
        "GST, CGST மற்றும் SGST ஆக, அல்லது IGST ஆக பிரிக்கப்படும்.",
        "Bank விவரங்களும் Terms-உம் இங்கே Print ஆகும்.",
        "மேலே வலது பக்கம் “Print or save PDF”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "cash-bill-create": {
      "title": "Walk-in வேலைக்கு Cash bill போட",
      "summary": "வாங்குபவர் பெயர், Lines சேர்த்து Bill போடுங்கள். இப்போதே பணம் கொடுத்தால் Paid ஆக குறியுங்கள்.",
      "steps": [
        "Walk-in buyer அல்லது List-ல் உள்ள Customer-ஐ தேர்ந்தெடுங்கள்.",
        "வாங்குபவர் பெயரையும், கீழே அவர் Phone எண்ணையும் type செய்யுங்கள்.",
        "Item-ஐ தேர்ந்தெடுங்கள் அல்லது வேலையை type செய்யுங்கள், பின் Quantity, Unit, Cost.",
        "பணம் கொடுத்திருந்தால் Paid in full now tick-ஐ அப்படியே விடுங்கள்; பின்னர் கொடுப்பார் என்றால் untick செய்யுங்கள்.",
        "Issue cash bill click செய்து, Bill page-ல் இருந்து Print செய்யுங்கள்."
      ],
      "tips": [
        "Customer master-ல் இல்லாதவருக்கு பொதுவான Walk-in customer பெயரில் Bill போடப்படும்; அவருடைய சொந்த பெயர், Phone Bill-ல் Print ஆகும்.",
        "Total-க்கு கீழே வரும் Payment note-ஐ Settings, Documents-ல் மாற்றலாம்."
      ]
    },
    "cash-bill-print": {
      "title": "Cash bill Print செய்ய",
      "summary": "Cash bill-ஐ சரிபார்த்து வாங்குபவருக்கு Print செய்யுங்கள்.",
      "steps": [
        "வாங்குபவர், Lines, Total, Total in words சரியா என்று பாருங்கள்.",
        "மேலே வலதுபுறம் Print or save PDF click செய்யுங்கள்."
      ],
      "tips": [
        "Settings, Documents-ல் On செய்திருந்தால் மட்டுமே Signature, Stamp படங்கள் Print ஆகும்."
      ]
    },
    "billing-invoice-print-check": {
      "title": "Invoice அனுப்பும் முன் GST-ஐ சரிபார்க்க",
      "summary": "HSN, GST rate-கள், Total-கள் சரியாக உள்ளதா என்று உறுதி செய்யுங்கள்.",
      "steps": [
        "ஒவ்வொரு line-லும் HSN code, GST சதவீதத்தை சரிபாருங்கள்.",
        "அதே State என்றால் CGST, SGST காட்டும், மற்றவற்றுக்கு IGST காட்டும்.",
        "தவறா? Invoice-ஐ Cancel செய்து புதியது போடுங்கள்."
      ]
    },
    "billing-print-receipt": {
      "title": "Customer-க்கு Receipt Print செய்ய",
      "summary": "Customer-இன் Payment அல்லது Advance-க்கு Receipt கொடுங்கள்.",
      "steps": [
        "Payment எதற்காக என்று சரிபாருங்கள்.",
        "வந்த தொகை, எழுத்திலும்.",
        "மேலே வலது பக்கம் “Print or save PDF”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "billing-receipt-adjusted": {
      "title": "ஒரு Advance எந்த Invoice-களுக்கு போனது என்று பார்க்க",
      "summary": "ஒரு Advance எங்கே Adjust ஆகியுள்ளது என்று பாருங்கள்.",
      "steps": [
        "Advance எந்த Order அல்லது Note-க்கு எதிராக வாங்கப்பட்டதோ அது.",
        "இந்த Advance Apply ஆன Invoice-கள்.",
        "வந்த முழு Advance தொகை."
      ]
    },
    "billing-record-advance": {
      "title": "Customer-இடமிருந்து Advance-ஐ பதிவு செய்ய",
      "summary": "Invoice போடும் முன்பே வந்த பணத்தை குறித்து வையுங்கள்.",
      "steps": [
        "பணம் கொடுத்த Customer-ஐ தேர்ந்தெடுங்கள்.",
        "எந்த Order-க்கு எதிராக என்று இருந்தால் அதை தேர்ந்தெடுங்கள்.",
        "வந்த தொகையை டைப் செய்யுங்கள்.",
        "எப்படி கொடுக்கப்பட்டது என்று தேர்ந்தெடுங்கள்.",
        "UTR அல்லது Cheque number-ஐ டைப் செய்யுங்கள்.",
        "“Record advance”-ஐ கிளிக் செய்து, பிறகு Receipt-ஐ Print செய்யுங்கள்."
      ]
    },
    "billing-advance-to-invoice": {
      "title": "Advance-ஐ பதிவு செய்து ஒரு Invoice-க்கு Apply செய்ய",
      "summary": "பயன்படுத்தாத Advance-களை கண்டுபிடித்து Customer-இன் Invoice-க்கு எதிராக Adjust செய்யுங்கள்.",
      "steps": [
        "இவ்வளவு Advance இன்னும் பயன்படுத்தப்படவில்லை.",
        "“With balance to apply”-ஐ கிளிக் செய்யுங்கள்.",
        "“Balance” என்பது இன்னும் Apply செய்ய மீதி உள்ளது.",
        "Invoice-ல், “Apply advance”-ன் கீழ் Advance-ஐ தேர்ந்தெடுங்கள்.",
        "“Apply advance”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "billing-receivables-ageing": {
      "title": "யார் பணம் தர வேண்டும், எவ்வளவு காலமாக என்று பார்க்க",
      "summary": "Customer due-களை காலம் வாரியாக பார்த்து, ஒரு Customer-இன் Statement-ஐ Open செய்யுங்கள்.",
      "steps": [
        "Net due, Overdue, 90 நாளுக்கு மேல், ஒரே பார்வையில்.",
        "Column-கள் ஒவ்வொரு Customer-இன் Due-களையும் தாமதமான நாட்கள் வாரியாக பிரிக்கும்.",
        "ஒரு Customer-ஐ கிளிக் செய்து அவருடைய Statement-ஐ Open செய்யுங்கள்."
      ]
    },
    "billing-receivables-export": {
      "title": "Receivables-ஐ Excel-ஆக Download செய்ய",
      "summary": "ஒவ்வொரு Customer-இன் Outstanding-ஐயும் Spreadsheet-ஆக பெறுங்கள்.",
      "steps": [
        "முதலில் Total-களை சரிபாருங்கள்.",
        "“Download Excel”-ஐ கிளிக் செய்யுங்கள்.",
        "Sort, Share அல்லது Print செய்ய File-ஐ Open செய்யுங்கள்."
      ]
    },
    "billing-customer-statement": {
      "title": "Customer-க்கு அவருடைய Statement-ஐ அனுப்ப",
      "summary": "ஒரு காலத்தை தேர்ந்தெடுத்து, Ledger-ஐ சரிபார்த்து, Statement-ஐ E-mail அல்லது Print செய்யுங்கள்.",
      "steps": [
        "From, To தேதிகளை போடுங்கள், அல்லது எல்லாவற்றுக்கும் காலியாக விடுங்கள்.",
        "ஒவ்வொரு Invoice, Payment, Credit-உம் Balance உடன்.",
        "Closing balance என்பது அவர் தர வேண்டியது.",
        "அனுப்ப “Email statement”-ஐ கிளிக் செய்யுங்கள்.",
        "அல்லது மேலே வலது பக்கம் “Print statement”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "billing-statement-open": {
      "title": "Open invoice-கள், பயன்படுத்தாத Credit-களை பார்க்க",
      "summary": "எந்த Invoice-கள் கொடுக்கப்படவில்லை, எந்த Credit-களை Adjust செய்யலாம் என்று பாருங்கள்.",
      "steps": [
        "Closing balance-ஐ சரிபாருங்கள்.",
        "கொடுக்காத Invoice-கள், Overdue நாட்களுடன்.",
        "இன்னும் Adjust செய்ய வேண்டிய Credit note-கள், Advance-கள்."
      ]
    },
    "billing-pay-vendor-bill": {
      "title": "Vendor bill-க்கு பணம் கொடுக்க",
      "summary": "ஒரு Supplier bill-க்கு எதிராக Payment-ஐ பதிவு செய்யுங்கள்.",
      "steps": [
        "கொடுக்காத Bill-கள் இங்கே பட்டியலாக இருக்கும்.",
        "நீங்கள் கொடுக்கும் Bill-ல் “Pay bill”-ஐ கிளிக் செய்யுங்கள்.",
        "Balance தானாக நிரம்பும். பகுதி Payment என்றால் அதை மாற்றுங்கள்.",
        "எப்படி கொடுத்தீர்கள் என்று தேர்ந்தெடுங்கள்.",
        "UTR அல்லது Cheque number-ஐ டைப் செய்யுங்கள்.",
        "“Record payment”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "billing-payables-vendor": {
      "title": "ஒரு Vendor-க்கு Due ஆன Bill-களை பார்க்க",
      "summary": "ஒரு Supplier-இன் Due-களை காலம் வாரியாக பாருங்கள்.",
      "steps": [
        "Net payable, Overdue, இந்த வாரம் Due.",
        "ஒரு Vendor-ஐ கிளிக் செய்தால் அவருடைய Bill-கள் மட்டும் தெரியும்.",
        "அவருடைய கொடுக்காத Bill-கள் கீழே தெரியும்.",
        "முழு பட்டியலுக்கு “Download Excel”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "billing-payments-vendor": {
      "title": "Vendor-க்கு கொடுத்த Payment-ஐ பதிவு செய்ய",
      "summary": "Supplier bill-ஐ தேர்ந்தெடுத்து நீங்கள் கொடுத்ததை பதிவு செய்யுங்கள்.",
      "steps": [
        "நீங்கள் பணம் கொடுத்த Vendor bill-ஐ தேர்ந்தெடுங்கள்.",
        "கொடுத்த தொகையை டைப் செய்யுங்கள்.",
        "எப்படி கொடுத்தீர்கள் என்று தேர்ந்தெடுங்கள்.",
        "UTR அல்லது Cheque number-ஐ டைப் செய்யுங்கள்.",
        "“Record vendor payment”-ஐ கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Customer payment-கள் Invoice page-ல் “Record payment” மூலம் பதிவு செய்யப்படும்."
      ]
    },
    "billing-payments-find": {
      "title": "ஒரு Payment அல்லது Receipt-ஐ கண்டுபிடிக்க",
      "summary": "உள்ளே வந்த பணம் அல்லது வெளியே போன பணம், Mode, தேதி வைத்து Filter செய்யுங்கள்.",
      "steps": [
        "“Received” அல்லது “Paid”-ஐ கிளிக் செய்யுங்கள்.",
        "Mode அல்லது Date range-ஐ தேர்ந்தெடுங்கள்; டைப் செய்யும்போதே பட்டியல் update ஆகும்.",
        "Customer receipt-ஐ Open செய்ய Reference-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "reports-monthly-profit": {
      "title": "இந்த மாத Profit-ஐ பார்க்க",
      "summary": "Sales, பொருட்களின் Cost, Expense-கள், Net profit-ஐ மாதம் வாரியாக பாருங்கள்.",
      "steps": [
        "அந்த காலத்துக்கான Sales, Gross profit, Net profit.",
        "ஒரு Financial year-ஐ தேர்ந்தெடுங்கள்; டைப் செய்யும்போதே பட்டியல் update ஆகும்.",
        "Bar-கள் Sales, Cost-கள். Line என்பது Net profit.",
        "அதே எண்கள், மாதம் மாதமாக.",
        "Share செய்ய “Download Excel”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "reports-by-salesperson": {
      "title": "Salesperson வாரியாக விற்பனையை பார்க்க",
      "summary": "ஒவ்வொரு Salesperson-க்கும் Won, Lost Quotation-கள், Conversion, Order-கள் மற்றும் விற்பனை. எல்லா Report-களையும் ஒரு Salesperson-க்கு மட்டும் Filter செய்யலாம்.",
      "steps": [
        "“By salesperson”-ஐ Open செய்யுங்கள்.",
        "ஒவ்வொரு வரியும் ஒரு Salesperson: அனுப்பிய, Won, Lost Quotation-கள், Order-கள், விற்பனை மற்றும் வசூலிக்க வேண்டியது.",
        "ஒரு Salesperson-ஐ தேர்ந்தெடுத்தால் அவருடைய கணக்கு மட்டும் வரும். Monthly P&L, Order profit, Lost business, Expenses by cost-லும் இதே Filter உள்ளது.",
        "Download Excel நீங்கள் தேர்ந்தெடுத்த Salesperson-ஐ அப்படியே வைத்துக்கொள்ளும்."
      ],
      "tips": [
        "Receivables, Invoices list, Owner's report, Follow-ups மற்றும் Sales dashboard-இலும் இதே Salesperson Filter உள்ளது.",
        "Not set என்பது Salesperson இல்லாத எல்லாவற்றையும் காட்டும், உதாரணமாக Tally-இலிருந்து வந்த Bill-கள்."
      ]
    },
    "reports-leads-by-employee": {
      "title": "ஒவ்வொரு ஊழியரும் சேர்த்த Lead-களை பார்க்க",
      "summary": "ஒவ்வொருவரும் எத்தனை Introduction, Enquiry சேர்த்தார், அவை இப்போது எந்த நிலையில் உள்ளன, யார் சேர்த்தார் என்று ஒவ்வொரு Lead-உம்.",
      "steps": [
        "“Leads by employee”-ஐ Open செய்யுங்கள்.",
        "இந்த Period-இல் சேர்த்த Lead-கள்: Introduction (நாம் முதலில் அணுகியது), Enquiry (அவர்கள் நம்மிடம் வந்தது) என பிரித்து.",
        "“By Lead of” யாருடைய Lead என்று காட்டும்; “By who added them” யார் Save செய்தார் என்று காட்டும். அதன் கீழ் ஒவ்வொரு Lead-உம் தேதி, வகை, Lead of, யார் சேர்த்தார், இப்போதைய நிலையுடன்.",
        "Download Excel இரண்டு Table-களையும் தரும்."
      ],
      "tips": [
        "இந்த தேர்வு வருவதற்கு முன் சேர்த்த Lead-கள் Not set என்று காட்டும். Lead-ஐ Edit செய்து Introduction அல்லது Enquiry தேர்ந்தெடுங்கள்."
      ]
    },
    "reports-sales-by-group": {
      "title": "Item group வாரியாக விற்பனையை பார்க்க",
      "summary": "ஒவ்வொரு Item group-க்கும் விற்பனை, அளவு, Cost, Margin மற்றும் அந்த Group-இல் உள்ள Item-கள்.",
      "steps": [
        "“Sales by item group”-ஐ Open செய்யுங்கள்.",
        "விற்பனையின் ஒரு பகுதி மட்டும் வேண்டுமென்றால் Period, Customer அல்லது Salesperson-ஐ தேர்ந்தெடுங்கள்.",
        "ஒவ்வொரு வரியும் ஒரு Item group, அதிக விற்பனை முதலில். ஒரு Group-ஐ கிளிக் செய்தால் அதன் Item-கள் வரும்.",
        "Download Excel எல்லா Group-களையும் அவற்றின் கீழ் உள்ள ஒவ்வொரு Item-ஐயும் தரும்."
      ],
      "tips": [
        "Item இல்லாத lines அல்லது Group இல்லாத Item-கள் Not grouped-இல் வரும். Items-இல் அந்த Item-க்கு Group கொடுத்தால் மாறிவிடும்.",
        "Delivery செய்த Order-க்கு எதிராக Bill போட்ட lines-க்கு மட்டுமே Cost தெரியும். Margin அந்த lines-இல் மட்டுமே கணக்கிடப்படும்."
      ]
    },
    "reports-order-profit": {
      "title": "நஷ்டமான Order-களை கண்டுபிடிக்க",
      "summary": "ஒவ்வொரு Customer order-இன் Revenue, Cost, Margin-ஐ பாருங்கள்.",
      "steps": [
        "“Order profit”-ஐ Open செய்யுங்கள்.",
        "குறைந்த Margin முதலில் வரும்படி Sort செய்யுங்கள்.",
        "சிவப்பு Margin என்றால் Bill போட்டதை விட Cost அதிகமான Order-கள்.",
        "ஒரு Order-ஐ கிளிக் செய்து அதன் lines-ஐ பாருங்கள்."
      ]
    },
    "reports-project-profit": {
      "title": "Project Margin, Budget-ஐ பார்க்க",
      "summary": "ஒவ்வொரு Project-க்கும் Contract value-ஐ உண்மையான Cost-உடன் ஒப்பிடுங்கள்.",
      "steps": [
        "“Project profit”-ஐ Open செய்யுங்கள்.",
        "பட்டியலை சுருக்க ஒரு Status-ஐ தேர்ந்தெடுங்கள்.",
        "Budget-ல் எவ்வளவு பயன்படுத்தியாகிவிட்டது என்று பாருங்கள்.",
        "Margin என்பது Contract value-இலிருந்து உண்மையான Cost-ஐ கழித்தது."
      ]
    },
    "reports-items-below-cost": {
      "title": "Cost-க்கு கீழே விற்ற Item-களை கண்டுபிடிக்க",
      "summary": "கடைசி Sale rate இன்றைய வாங்கும் விலையை விட குறைவாக உள்ள Item-களை கண்டுபிடியுங்கள்.",
      "steps": [
        "“Item margins”-ஐ Open செய்யுங்கள்.",
        "“Only selling below cost”-ஐ Tick செய்யுங்கள்; டைப் செய்யும்போதே பட்டியல் update ஆகும்.",
        "சிவப்பு Row-கள் கடைசியாக Cost-க்கு கீழே விற்கப்பட்டவை."
      ],
      "tips": [
        "அடுத்த Quote-க்கு முன் Rate-ஐ update செய்யுமாறு Sales-க்கு சொல்லுங்கள்."
      ]
    },
    "reports-customer-profit": {
      "title": "எந்த Customer-களிடம் நமக்கு அதிக லாபம் என்று பார்க்க",
      "summary": "Customer வாரியாக Revenue, Profit, Outstanding-ஐ ஒப்பிடுங்கள்.",
      "steps": [
        "“Customer profit”-ஐ Open செய்யுங்கள்.",
        "பெயர் வைத்து ஒரு Customer-ஐ Search செய்யுங்கள்.",
        "ஒவ்வொரு Customer-க்கும் Gross profit, Margin, Outstanding."
      ]
    },
    "emails-check-sent": {
      "title": "Reminder Customer-க்கு போய் சேர்ந்ததா என்று பார்க்க",
      "summary": "ஒரு E-mail-ஐ கண்டுபிடித்து அது Sent ஆனதா, Failed ஆனதா என்று பாருங்கள்.",
      "steps": [
        "Customer E-mail அல்லது Subject வைத்து Search செய்யுங்கள்.",
        "Queued, Sent, Failed அல்லது Logged வைத்து Filter செய்யுங்கள்.",
        "E-mail-ஐ படிக்க Subject-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "emails-resend": {
      "title": "Failed ஆன E-mail-களை மீண்டும் அனுப்ப",
      "summary": "Failed E-mail-களை Retry செய்யுங்கள் அல்லது Queue-வை இப்போதே அனுப்புங்கள்.",
      "steps": [
        "இதில் Demo mode என்று இருந்தால், E-mail-கள் Log மட்டுமே ஆகும்.",
        "என்ன போகவில்லை என்று பார்க்க “Failed”-ஐ கிளிக் செய்யுங்கள்.",
        "மீண்டும் முயற்சிக்க “Retry failed”-ஐ கிளிக் செய்யுங்கள்.",
        "காத்திருக்கும் E-mail-களை அனுப்ப “Send queued now”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "emails-read": {
      "title": "ஒரு E-mail-ஐ படித்து மீண்டும் அனுப்ப",
      "summary": "Message-ஐயும், அது யாருக்கு போனது என்பதையும் பார்த்து, தேவைப்பட்டால் மீண்டும் அனுப்புங்கள்.",
      "steps": [
        "யாருக்கு போனது, எப்போது அனுப்பப்பட்டது என்று பாருங்கள்.",
        "Customer இதை இப்படித்தான் பார்ப்பார்.",
        "Failed ஆகியிருந்தால் “Retry send”-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "emails-related": {
      "title": "ஒரு E-mail எந்த Invoice பற்றியது என்று Open செய்ய",
      "summary": "ஒரு Reminder-இலிருந்து அதன் Invoice அல்லது Order-க்கு நேராக போங்கள்.",
      "steps": [
        "“Related” அந்த E-mail எதைப் பற்றியது என்று காட்டும்.",
        "அதை Open செய்ய Link-ஐ கிளிக் செய்யுங்கள்.",
        "Customer பணம் கொடுத்திருந்தால் அங்கே Payment-ஐ பதிவு செய்யுங்கள்."
      ]
    },
    "invoices-new-customer": {
      "title": "Invoice போடும்போதே புதிய Customer சேர்க்க",
      "summary": "Invoice page-இலிருந்தே Customer-ஐ சேர்க்கலாம். Invoice-ல் டைப் செய்தது அப்படியே இருக்கும்.",
      "steps": [
        "Customer பட்டியலுக்கு அருகில் உள்ள “New customer”-ஐ கிளிக் செய்யுங்கள்.",
        "பெயர், GSTIN, Phone, Address டைப் செய்யுங்கள். GSTIN-இலிருந்து State தானாக நிரம்பும்.",
        "“Add customer” கிளிக் செய்யுங்கள். புதிய Customer இந்த Invoice-க்கு தேர்ந்தெடுக்கப்படும்."
      ],
      "tips": [
        "இதே பட்டன் Cash bill-லும் New customer order-லும் உள்ளது.",
        "பட்டன் தெரியவில்லையா? Customer சேர்க்க அனுமதி உள்ளவரிடம் சேர்க்கச் சொல்லுங்கள்."
      ]
    },
    "invoices-line-hsn": {
      "title": "ஒவ்வொரு Line-ன் HSN code-ஐ சரிபார்க்க",
      "summary": "Item lines-க்கு HSN, Item master-இலிருந்து வரும். மற்ற Lines-க்கு ஒரு பரிந்துரை வரும், அதை மாற்றலாம்.",
      "steps": [
        "ஒரு Item-ஐ தேர்ந்தெடுங்கள் அல்லது Description டைப் செய்யுங்கள்.",
        "HSN/SAC தானாக நிரம்பும். தவறாக இருந்தால் அதன் மேல் டைப் செய்யுங்கள்.",
        "Item line-ல் Code-ஐ மாற்றினீர்களா? அதை Item-லேயே வைத்துக்கொள்ள “Also save to the item master” tick செய்தபடியே விடுங்கள்."
      ],
      "tips": [
        "Line-ல் உள்ள HSN, Invoice-ல் print ஆகும்."
      ]
    },
    "invoices-payment-terms": {
      "title": "பணம் செலுத்தும் முறை அல்லது Terms-ஐ தேர்ந்தெடுக்க",
      "summary": "Customer எப்படி பணம் கொடுக்கிறார் என்று தேர்ந்தெடுங்கள், அல்லது உங்கள் சொந்த Terms-ஐ டைப் செய்யுங்கள்.",
      "steps": [
        "பட்டியலில் இருந்து தேர்ந்தெடுங்கள். இது Customer-ன் Credit days உடன் தொடங்கும்.",
        "உங்கள் சொந்த Terms டைப் செய்ய “Other” தேர்ந்தெடுங்கள்.",
        "நாட்கள் எண்ணிக்கையை தேர்ந்தெடுத்தால், நீங்கள் Due date டைப் செய்யாத வரை, Invoice date-இலிருந்து Due date அமையும்."
      ],
      "tips": [
        "Terms, Invoice-ல் print ஆகும். Invoice போட்ட பிறகு மாற்ற “Edit invoice” பயன்படுத்துங்கள்."
      ]
    },
    "purchase-orders-new-supplier": {
      "title": "PO போடும்போதே புதிய Supplier சேர்க்க",
      "summary": "PO page-இலிருந்தே Supplier-ஐ சேர்க்கலாம். PO-ல் டைப் செய்தது அப்படியே இருக்கும்.",
      "steps": [
        "Vendor பட்டியலுக்கு அருகில் உள்ள “New supplier”-ஐ கிளிக் செய்யுங்கள்.",
        "பெயர், GSTIN, Phone, Address டைப் செய்யுங்கள்.",
        "“Add supplier” கிளிக் செய்யுங்கள். புதிய Supplier இந்த PO-க்கு தேர்ந்தெடுக்கப்படும்."
      ],
      "tips": [
        "இதே பட்டன் Purchase invoice form-லும் உள்ளது.",
        "Owner மட்டுமே Supplier சேர்க்க முடியும். மற்றவர்களுக்கு Owner-இடம் கேட்கச் சொல்லும் குறிப்பு தெரியும்."
      ]
    },
    "items-missing-hsn": {
      "title": "இல்லாத HSN code-களை நிரப்ப",
      "summary": "HSN இல்லாத Item-களை பட்டியலிட்டு, ஒவ்வொரு Row-லும் Code சேர்க்கவும்.",
      "steps": [
        "“Missing HSN” கிளிக் செய்யுங்கள். எத்தனை Item-களுக்கு Code இல்லை என்று எண் காட்டும்.",
        "ஒரு Row-ல் HSN டைப் செய்து “Save” கிளிக் செய்யுங்கள்.",
        "Code வந்தவுடன் அந்த Item பட்டியலில் இருந்து போய்விடும்."
      ],
      "tips": [
        "Accounts ஒரு Item-ன் HSN, GST % மட்டுமே மாற்ற முடியும். மற்ற எல்லாவற்றையும் Owner மாற்றலாம்."
      ]
    },
    "items-hsn-gst-edit": {
      "title": "ஒரு Item-ன் HSN அல்லது GST % மாற்ற",
      "summary": "Invoice, Quotation-கள் Item-இலிருந்து எடுக்கும் HSN code அல்லது GST rate-ஐ திருத்துங்கள்.",
      "steps": [
        "Item page-ல் “HSN and GST” பகுதியை பாருங்கள்.",
        "HSN code-ஐ டைப் செய்யுங்கள், 4 முதல் 8 இலக்கங்கள்.",
        "“Save HSN and GST” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "புதிய Invoice, Quotation, PO-கள் புதிய Code-ஐ எடுக்கும். ஏற்கனவே போட்ட Bill-கள் சேமித்த Code-ஐயே வைத்திருக்கும்."
      ]
    }
  }
};
