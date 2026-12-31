import type { HelpTranslations } from "../i18n";

/** Tamil help text for screens/sell-deliver.ts (same routes and topic ids). Maintainer: Sirah Digital. */
export const taSellDeliver: HelpTranslations = {
  "screens": {
    "/quotations": {
      "title": "Quotations",
      "intro": "எல்லா Quotation-களும் அவற்றின் Status, மதிப்பு மற்றும் அடுத்த Follow-up உடன் இங்கே இருக்கும். புதிய Quotation-ஐ இங்கிருந்து தொடங்குங்கள், Approval-க்காக காத்திருப்பவற்றையும் பாருங்கள்."
    },
    "/quotations/new": {
      "title": "New quotation",
      "intro": "Step 1-ல் Customer, Project மற்றும் standard BOQ-ஐ தேர்ந்தெடுங்கள். Step 2 என்பது BOQ grid, அங்கே அளவுகளை (quantity) டைப் செய்யுங்கள்."
    },
    "/quotations/[id]": {
      "title": "Quotation",
      "intro": "ஒரு Quotation, அதன் BOQ, மொத்தத் தொகை, Approval மற்றும் Follow-up-கள். இங்கிருந்தே அனுப்பலாம், won அல்லது lost என்று குறிக்கலாம், அல்லது revise செய்யலாம்."
    },
    "/quotations/[id]/edit": {
      "title": "Edit quotation",
      "intro": "Quotation-ல் அளவு, rate, Markup அல்லது terms-ஐ மாற்றுங்கள். Quantity உள்ள lines மட்டுமே Save ஆகும்."
    },
    "/quotations/[id]/print": {
      "title": "Print quotation",
      "intro": "Customer பார்க்கும் அதே Quotation, உங்கள் letterhead-ல். Print செய்யுங்கள் அல்லது PDF-ஆக Save செய்யுங்கள்."
    },
    "/boq-import": {
      "title": "Import BOQ",
      "intro": "Consultant அனுப்பிய BOQ-ஐ Excel, PDF அல்லது photo-வாக Upload செய்யுங்கள். ஒவ்வொரு row-ம் உங்கள் items-உடன் சமீபத்திய விலையுடன் match செய்யப்படும், நீங்கள் சரிபார்த்தவுடன் ஒரு Draft Quotation தயார்."
    },
    "/follow-ups": {
      "title": "Follow-ups",
      "intro": "அனுப்பப்பட்டு இன்னும் open-ஆக உள்ள எல்லா Quotation-களும், அடுத்து எப்போது call செய்ய வேண்டும் என்று பிரித்துக் காட்டப்படும். Call செய்யுங்கள், Customer சொன்னதைப் பதிவு செய்யுங்கள், won அல்லது lost என்று close செய்யுங்கள்."
    },
    "/customers": {
      "title": "Customers",
      "intro": "Customers, consultants மற்றும் builders, ஒவ்வொருவரும் எவ்வளவு தர வேண்டும் என்பதுடன். ஒரு Customer-ஐ open செய்தால் அவருடைய Quotation, Order, Invoice எல்லாம் பார்க்கலாம்."
    },
    "/customers/new": {
      "title": "New customer",
      "intro": "Quotation மற்றும் Invoice-ல் print ஆகும் விவரங்களுடன் ஒரு Customer, consultant அல்லது builder-ஐ சேருங்கள்."
    },
    "/customers/[id]": {
      "title": "Customer",
      "intro": "ஒரு Customer பற்றிய எல்லாம்: Quotations, Orders, Invoices மற்றும் நிலுவை, extinguishers, விலை வரலாறு."
    },
    "/customers/[id]/edit": {
      "title": "Edit customer",
      "intro": "Customer-ன் contact விவரங்கள், GSTIN, Payment terms, credit limit அல்லது reminders-ஐ மாற்றுங்கள்."
    },
    "/boq-templates": {
      "title": "BOQ templates",
      "intro": "ஒவ்வொரு system-க்கும் standard BOQ, அதனால் Quotation-ல் எந்த line-ம் விடுபடாது. ஒன்றைத் தேர்ந்தெடுத்து Quotation-ஐ தொடங்குங்கள்."
    },
    "/boq-templates/new": {
      "title": "New BOQ template",
      "intro": "ஒரு standard BOQ-ஐ உருவாக்குங்கள்: sections, BOQ refs மற்றும் item master-உடன் இணைந்த items."
    },
    "/boq-templates/[id]": {
      "title": "BOQ template",
      "intro": "ஒரு standard BOQ, அதன் lines மற்றும் default Markup-ல் rates. இதை வைத்து Quote செய்யலாம், edit செய்யலாம் அல்லது copy செய்யலாம்."
    },
    "/boq-templates/[id]/edit": {
      "title": "Edit BOQ template",
      "intro": "Template-ன் பெயர், lines மற்றும் default அளவுகளை மாற்றுங்கள். ஏற்கனவே போட்ட Quotation-கள் மாறாது."
    },
    "/orders": {
      "title": "Orders & delivery",
      "intro": "Customer purchase orders, ஒவ்வொரு line-ன் Delivery status-உடன். Pending எதுவும் மறக்கப்படாது."
    },
    "/orders/new": {
      "title": "New customer order",
      "intro": "Won ஆன Quotation-ல் இருந்தோ அல்லது கையால் டைப் செய்தோ, Customer purchase order-ஐ பதிவு செய்யுங்கள், line வாரியாக Delivery-ஐ track செய்ய."
    },
    "/orders/[id]": {
      "title": "Customer order",
      "intro": "ஒரு Customer PO: lines மற்றும் அவற்றின் Delivery status, Challans, Invoices, Advances மற்றும் returns."
    },
    "/orders/[id]/challan/[deliveryId]": {
      "title": "Delivery challan",
      "intro": "ஒரு dispatch-க்கான Delivery challan, Print செய்து வண்டியுடன் அனுப்ப தயார்."
    },
    "/returns": {
      "title": "Returns",
      "intro": "Customer returns (Credit notes) மற்றும் Vendor-க்கு returns (Debit notes) எல்லாம் ஒரே இடத்தில்."
    },
    "/returns/new": {
      "title": "New customer return",
      "intro": "Customer-இடமிருந்து திரும்பி வரும் பொருட்களைப் பதிவு செய்யுங்கள். Post செய்தால் Credit note உருவாகும், அந்த line மீண்டும் pending ஆகும்."
    },
    "/returns/[id]": {
      "title": "Credit note",
      "intro": "ஒரு Customer return. Draft-ஐ Post செய்து Credit note உருவாக்குங்கள், Print செய்யுங்கள், Customer-ன் Invoice-களுக்கு எதிராக adjust செய்யுங்கள்."
    },
    "/returns/[id]/edit": {
      "title": "Edit credit note",
      "intro": "Post செய்வதற்கு முன் Draft Customer return-ஐ மாற்றுங்கள்."
    },
    "/returns/[id]/print": {
      "title": "Print credit note",
      "intro": "Customer-க்கு போகும் Credit note, GST-உடன்."
    },
    "/returns/vendor/new": {
      "title": "Return to vendor",
      "intro": "பொருட்களை supplier-க்கு திருப்பி அனுப்புங்கள். Post செய்தால் Debit note உருவாகும், பொருட்கள் Stock-ல் இருந்து குறையும், நீங்கள் தர வேண்டிய தொகையும் குறையும்."
    },
    "/returns/vendor/[id]": {
      "title": "Debit note",
      "intro": "Vendor-க்கு ஒரு return. Draft-ஐ Post செய்யுங்கள், Debit note-ஐ Print செய்யுங்கள், Vendor-ன் bills-க்கு எதிராக adjust செய்யுங்கள்."
    },
    "/returns/vendor/[id]/edit": {
      "title": "Edit debit note",
      "intro": "Post செய்வதற்கு முன் Draft Vendor return-ஐ மாற்றுங்கள்."
    },
    "/returns/vendor/[id]/print": {
      "title": "Print debit note",
      "intro": "Vendor-க்கு போகும் Debit note, GST-உடன்."
    }
  },
  "topics": {
    "orders-invoice-after-delivery": {
      "title": "Order முழுவதும் Delivery ஆன பிறகு Invoice",
      "summary": "முழு Order-ம் அனுப்பப்பட்ட பிறகு Goods-க்கு Bill போடப்படும், எல்லா Challan-களும் ஒரே Invoice-ல்.",
      "steps": [
        "Goods எவ்வளவு Delivery ஆனது என்று இது காட்டும், உதாரணமாக 10-ல் 7.",
        "மீதி Delivery ஆகும் வரை Invoice காத்திருக்கும். அடுத்த Delivery-ஐ இங்கிருந்து பதிவு செய்யுங்கள்.",
        "முன்பே Bill போட, “Invoice early” கிளிக் செய்து காரணம் சொல்லுங்கள். Owner முடிவு செய்வார்.",
        "Owner இந்த கோரிக்கையை இங்கே Approve செய்வார் அல்லது மறுப்பார்."
      ],
      "tips": [
        "Erection, labour மற்றும் service lines-க்கு Challan தேவையில்லை; அவை Goods உடன் Bill ஆகும்.",
        "Owner-ன் ஒரு Approval ஒரு Invoice-க்கு மட்டும்."
      ]
    },
    "orders-add-expense": {
      "title": "இந்த Order-க்கு செலவை சேர்ப்பது",
      "summary": "Supply Order-க்கு ஆன Petrol, Transport அல்லது Labour செலவு அதன் லாபத்தில் சேரும்.",
      "steps": [
        "“Add expense” கிளிக் செய்யுங்கள். இந்த Order ஏற்கனவே தேர்வு செய்யப்பட்டு Voucher திறக்கும்.",
        "“Vendor POs and profit” திறங்கள்.",
        "“Profit after expenses” Approve ஆன Voucher-களை மட்டும் கணக்கிடும்."
      ],
      "tips": [
        "Project-ன் பகுதியான Order என்றால், செலவு Project-ன் Cost-ல் சேரும்."
      ]
    },
    "orders-ready-to-invoice": {
      "title": "Invoice போட தயாரான Orders",
      "summary": "முழுவதும் Delivery ஆன, ஆனால் இன்னும் முழுமையாக Bill ஆகாத Orders.",
      "steps": [
        "இந்த Orders-ஐ பார்க்க “Ready to invoice” கிளிக் செய்யுங்கள்.",
        "ஒரு Order-ஐ திறந்து “Create invoice” கிளிக் செய்யுங்கள்."
      ]
    },
    "quotations-edit-install": {
      "title": "Installation மற்றும் Commissioning charges சேர்ப்பது",
      "summary": "Painting, Electrical cabling, Testing மற்றும் Commissioning, Manpower, Transport ஆகியவற்றை தனி section-ஆக Quote செய்யுங்கள்.",
      "steps": [
        "\"Add installation and commissioning\" கிளிக் செய்யுங்கள். தயாரான lines தனி section-ல் வரும்.",
        "இந்த வேலைக்குத் தேவையான lines-க்கு Quantity மற்றும் Erection rate டைப் செய்யுங்கள். 0-வில் விட்ட lines Save ஆகாது.",
        "\"Save changes\" கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "இவை Service lines. இவை வாங்கப்படுவதில்லை, Stock-லும் வைக்கப்படுவதில்லை, அதனால் What to buy மற்றும் Stock reservation-ல் வராது.",
        "Customer copy-ல் இவை தனி section-ஆக, தனி மொத்தத்துடன் அச்சாகும். Order மற்றும் Invoice-க்கும் தொடர்ந்து செல்லும்."
      ]
    },
    "quotations-create": {
      "title": "BOQ template-ல் இருந்து Quotation உருவாக்குவது",
      "summary": "Customer மற்றும் standard BOQ-ஐ தேர்ந்தெடுங்கள், அளவுகளை டைப் செய்தால் சமீபத்திய விலைகள் தானாக வரும்.",
      "steps": [
        "தொடங்க “New quotation” பட்டனை கிளிக் செய்யுங்கள்.",
        "இந்த Quotation எந்த Customer-க்கு என்று தேர்ந்தெடுங்கள்.",
        "Project பெயரை டைப் செய்யுங்கள், உதாரணமாக புதிய warehouse.",
        "அந்த system-க்கான standard BOQ-ஐ தேர்ந்தெடுங்கள்.",
        "அளவுகளை டைப் செய்ய “Next” கிளிக் செய்யுங்கள்.",
        "உங்களுக்கு தேவையான lines-ல் மட்டும் அளவுகளை டைப் செய்யுங்கள்.",
        "“Save quotation” கிளிக் செய்யுங்கள். அது Draft-ஆக Save ஆகும்."
      ],
      "tips": [
        "பூஜ்ஜியத்தில் விட்ட lines Save ஆகாது, அதனால் அவற்றை delete செய்ய தேவையில்லை."
      ]
    },
    "quotations-find": {
      "title": "Quotation-ஐ கண்டுபிடித்து அது எந்த நிலையில் உள்ளது என்று பார்ப்பது",
      "summary": "Status pills மற்றும் Search வைத்து எந்த Quotation-ஐயும் கண்டுபிடித்து open செய்யுங்கள்.",
      "steps": [
        "உங்கள் open pipeline, wins மற்றும் conversion-ஐ ஒரே பார்வையில் பாருங்கள்.",
        "List-ஐ Filter செய்ய ஒரு Status-ஐ கிளிக் செய்யுங்கள், உதாரணமாக “Sent”.",
        "Number, Customer, Project அல்லது Site வைத்து Search செய்யுங்கள்.",
        "சிவப்பு Follow-up தேதி என்றால் call தாமதமாகிவிட்டது.",
        "Open செய்ய Quotation number-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "quotations-awaiting-approval": {
      "title": "Approval-க்காக காத்திருக்கும் Quotation-களைப் பார்ப்பது",
      "summary": "அனுப்புவதற்கு முன் Owner-ன் Approval தேவைப்படும் எல்லா Quotation-களையும் ஒரே கிளிக்கில் பார்க்கலாம்.",
      "steps": [
        "அந்த Quotation-களை மட்டும் பார்க்க “Awaiting approval” கிளிக் செய்யுங்கள்.",
        "ஒவ்வொன்றிலும் Customer, மதிப்பு மற்றும் யார் தயார் செய்தார் என்று தெரியும்.",
        "Review செய்து Approve செய்ய Quotation-ஐ open செய்யுங்கள்."
      ]
    },
    "quotations-start-from-excel": {
      "title": "Consultant-ன் Excel BOQ-ல் இருந்து தொடங்குவது",
      "summary": "Customer தங்கள் சொந்த BOQ-ஐ Excel-ல் அனுப்பினால், டைப் செய்யாமல் அதை import செய்யுங்கள்.",
      "steps": [
        "“Import consultant BOQ” கிளிக் செய்யுங்கள்.",
        "BOQ எந்த Customer-இடமிருந்து வந்தது என்று தேர்ந்தெடுங்கள்.",
        "உங்களுக்கு வந்த Excel file-ஐ அப்படியே தேர்ந்தெடுங்கள்.",
        "“Read BOQ and match items” கிளிக் செய்யுங்கள்."
      ]
    },
    "quotations-new-choose": {
      "title": "Customer, Project மற்றும் BOQ-ஐ தேர்ந்தெடுப்பது",
      "summary": "சரியான template lines சமீபத்திய விலைகளுடன் load ஆக Step 1-ஐ நிரப்புங்கள்.",
      "steps": [
        "List-ல் இருந்து ஏற்கனவே உள்ள Customer-ஐ தேர்ந்தெடுங்கள்.",
        "புதிய Customer-ஆ? இதை open செய்து அவர் பெயர் மற்றும் Phone-ஐ சேருங்கள்.",
        "Project பெயரை டைப் செய்யுங்கள்.",
        "Site location-ஐ டைப் செய்யுங்கள்.",
        "Standard BOQ-ஐ அல்லது blank Quotation-ஐ தேர்ந்தெடுங்கள்.",
        "Validity days-ஐ சரிபார்க்கவும். வழக்கமாக 30 days.",
        "“Next: enter quantities” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Consultant-ன் Excel இருக்கிறதா? அதற்கு பதில் “Import BOQ” பயன்படுத்துங்கள், டைப் செய்ய வேண்டாம்."
      ]
    },
    "quotations-new-quantities": {
      "title": "அளவுகளை டைப் செய்து Quotation-ஐ Save செய்வது",
      "summary": "தேவையான lines-ல் அளவுகளை டைப் செய்யுங்கள், விலை மற்றும் Margin-ஐ சரிபார்த்து Save செய்யுங்கள்.",
      "steps": [
        "ஒரு line-க்கு நேராக போக BOQ-ல் Search செய்யுங்கள்.",
        "Quantity-ஐ டைப் செய்யுங்கள். மற்ற lines-ஐ பூஜ்ஜியத்தில் விடுங்கள்.",
        "Supply rates சமீபத்திய Purchase விலை கூட Markup சேர்த்து வரும்.",
        "சிவப்பு Margin என்றால் Owner Approve செய்ய வேண்டும்.",
        "வேறு item தேவையா? Item master-ல் இருந்து சேருங்கள்.",
        "GST உட்பட Grand total-ஐ சரிபார்க்கவும்.",
        "“Save quotation” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "“Stale” குறி என்றால் Purchase விலை பழையது. அனுப்புவதற்கு முன் Purchase team-இடம் உறுதி செய்யச் சொல்லுங்கள்."
      ]
    },
    "quotations-send": {
      "title": "Quotation-ஐ Customer-க்கு அனுப்புவது",
      "summary": "Lines மற்றும் மொத்தத் தொகையை சரிபார்த்து, Print அல்லது Email செய்து, sent என்று குறியுங்கள்.",
      "steps": [
        "BOQ lines மற்றும் அளவுகளை சரிபார்க்கவும்.",
        "Grand total மற்றும் taxable value-ஐ சரிபார்க்கவும்.",
        "Customer-க்காக PDF Save செய்ய “Print” கிளிக் செய்யுங்கள்.",
        "அல்லது PDF attach செய்து அனுப்ப “Email” கிளிக் செய்யுங்கள்.",
        "நீங்களே அனுப்பிவிட்டீர்களா? “Mark as sent” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Sent என்று குறித்தால் முதல் Follow-up இரண்டு நாள் கழித்து schedule ஆகும்.",
        "அனுப்பிய பிறகு Customer மாற்றம் கேட்டாரா? “More actions”-ல் உள்ள “Revise” பயன்படுத்துங்கள், பழைய version பதிவில் இருக்கும்."
      ]
    },
    "quotations-mark-won": {
      "title": "Quotation-ஐ won என்று குறித்து Customer PO-வை பதிவு செய்வது",
      "summary": "Customer Order கொடுத்ததும், அவர்களின் PO-வை டைப் செய்யுங்கள், Sales order தானாக உருவாகும்.",
      "steps": [
        "“Mark won” கிளிக் செய்யுங்கள்.",
        "Customer-ன் PO number-ஐ டைப் செய்யுங்கள்.",
        "அவர்களின் Order-ல் print ஆன PO date-ஐ கொடுங்கள்.",
        "எதிர்பார்க்கும் Delivery தேதியை டைப் செய்யுங்கள்.",
        "Site-க்கு ஒரு Project open செய்ய இதை tick செய்தபடியே விடுங்கள்.",
        "“Mark won and create order” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "அதே lines மற்றும் rates-உடன் Order, “Orders and delivery”-ல் தெரியும்."
      ]
    },
    "quotations-request-approval": {
      "title": "Owner-ன் Approval கேட்பது",
      "summary": "Cost-க்கு கீழ், minimum Margin-க்கு கீழ் அல்லது minimum விலைக்கு கீழ் உள்ள விலைகளுக்கும், எல்லா Refill Quotation-களுக்கும் அனுப்புவதற்கு முன் Owner-ன் Approval தேவை.",
      "steps": [
        "இந்த Quotation-க்கு Approval தேவையா என்று “Approval” box காட்டும்.",
        "ஏன் என்று படியுங்கள், உதாரணமாக ஒரு line cost-க்கு கீழ் உள்ளது அல்லது இது ஒரு Refill Quotation.",
        "Owner-க்கு ஒரு சிறிய note சேருங்கள்.",
        "“Request approval” கிளிக் செய்யுங்கள்.",
        "Owner Approve செய்தவுடன் அனுப்புவதும் “Mark won”-ம் திறக்கும்."
      ],
      "tips": [
        "Approval-க்குப் பிறகு விலைகளை மாற்றினால், Quotation மீண்டும் Approval-க்கு போகும்.",
        "Refill tracker-ல் இருந்து தொடங்கும் Refill Quotation-கள், விலை சரியாக இருந்தாலும், எப்போதும் Owner-க்கு போகும்."
      ]
    },
    "quotations-approve": {
      "title": "Quotation-ஐ Approve செய்வது அல்லது மாற்றங்கள் கேட்பது",
      "summary": "முடிவுக்கு அருகிலேயே Project estimate-ஐ பாருங்கள், பிறகு Approve செய்யுங்கள், அல்லது என்ன மாற்ற வேண்டும் என்ற note-உடன் Team-க்கு திருப்பி அனுப்புங்கள்.",
      "steps": [
        "இந்த Quotation-க்கு உங்கள் Approval ஏன் தேவை என்று படியுங்கள்.",
        "Project estimate-ஐ சரிபார்க்கவும்: Materials, Labour, Overheads-ன் உண்மையான cost, Discount-க்குப் பிறகு Quote மதிப்பு மற்றும் Margin.",
        "ஒவ்வொரு line-ஐயும் பார்க்க வேண்டுமென்றால் முழு Estimate-ஐ open செய்யுங்கள்.",
        "வேண்டுமென்றால் ஒரு note சேருங்கள்.",
        "Team அனுப்ப அனுமதிக்க “Approve” கிளிக் செய்யுங்கள். Cost-க்கு கீழ், Margin குறைவு அல்லது பெரிய Discount என்றால் முதலில் ஒரு எச்சரிக்கை வரும்: உறுதியாக இருந்தால் “Approve anyway” கிளிக் செய்யுங்கள்.",
        "ஏதாவது மாற்ற வேண்டுமா? “Request changes”-ஐ open செய்யுங்கள்.",
        "Team என்ன மாற்ற வேண்டும் என்று எழுதுங்கள், பிறகு “Send back for changes” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "எந்த Discount-ஐயும் நீங்கள் Approve செய்யலாம். மீண்டும் Cost போட வேண்டியதில்லை: நீங்கள் உறுதி செய்த எச்சரிக்கைகள் History-ல் சேமிக்கப்படும்.",
        "Approval கேட்டவரும் Quotation தயாரித்தவரும் உங்கள் note-ஐ அவர்களின் Home-ன் மேலேயும் ஒரு Alert-ஆகவும் பெறுவார்கள்."
      ]
    },
    "quotations-changes-requested": {
      "title": "Owner கேட்ட மாற்றங்களைச் செய்து திருப்பி அனுப்புவது",
      "summary": "Owner மாற்றங்கள் கேட்டால், அவரின் note-படி Quotation-ஐ update செய்து, ஒரு பதிலுடன் Approval-க்கு திருப்பி அனுப்புங்கள்.",
      "steps": [
        "Quotation-ன் மேலே உள்ள Owner-ன் note-ஐ படியுங்கள்.",
        "“Edit quotation” கிளிக் செய்து மாற்றங்களைச் செய்யுங்கள். அந்த note Editor-ன் மேலேயும் இருக்கும்.",
        "Quotation-க்கு திரும்பி, என்ன மாற்றினீர்கள் என்று எழுதுங்கள்.",
        "“Send back for approval” கிளிக் செய்யுங்கள்.",
        "Owner-ன் note, உங்கள் பதில், முன்பும் பின்பும் உள்ள Total-கள் History-ல் இருக்கும்."
      ],
      "tips": [
        "Update செய்த Quotation-ஐ Owner Approve செய்யும் வரை அனுப்புவது, Email மற்றும் “Mark won” பூட்டியே இருக்கும்."
      ]
    },
    "quotations-log-follow-up": {
      "title": "Follow-up call-ஐ பதிவு செய்வது",
      "summary": "Customer-இடம் பேசிய பிறகு, அவர் சொன்னதையும் அடுத்து எப்போது call செய்வது என்றும் குறித்து வையுங்கள்.",
      "steps": [
        "“Follow-ups” Tab-ஐ open செய்யுங்கள்.",
        "Customer-ஐ தொடர்பு கொள்ள “Call” அல்லது “WhatsApp” தட்டுங்கள்.",
        "எப்படி பேசினீர்கள் என்று தேர்ந்தெடுங்கள்: call, visit, email அல்லது WhatsApp.",
        "பேச்சின் முடிவை (outcome) தேர்ந்தெடுங்கள்.",
        "Customer சொன்னதை டைப் செய்யுங்கள்.",
        "அடுத்த call தேதியைக் கொடுங்கள்.",
        "“Log follow-up” கிளிக் செய்யுங்கள்."
      ]
    },
    "quotations-estimate-negotiate": {
      "title": "Estimate-ஐயும் எவ்வளவு வரை negotiate செய்யலாம் என்றும் பார்ப்பது",
      "summary": "இந்த வேலைக்கு உங்களுக்கு ஆகும் செலவு, உங்கள் Margin, ஏற்றுக்கொள்ளக்கூடிய குறைந்த விலை எல்லாம் பாருங்கள்.",
      "steps": [
        "“Estimate” Tab-ஐ open செய்யுங்கள்.",
        "Materials, labour மற்றும் overheads சேர்ந்து மொத்த cost ஆகும்.",
        "இப்போதைய Margin-ஐ உங்கள் minimum-உடன் ஒப்பிட்டு meter காட்டும்.",
        "நீங்கள் ஏற்கக்கூடிய குறைந்த விலையையும் கொடுக்கக்கூடிய அதிகபட்ச discount-ஐயும் படியுங்கள்.",
        "புதிய Margin-ஐ பார்க்க client கேட்கும் discount-ஐ டைப் செய்யுங்கள்."
      ],
      "tips": [
        "What-if-ல் நீங்கள் டைப் செய்யும் எதுவும் Save ஆகாது.",
        "Labour cost மற்றும் overheads-ஐ Admin “Settings”, “Pricing defaults”-ல் அமைக்கிறார்."
      ]
    },
    "quotations-recheck-prices": {
      "title": "இன்றைய விலைகளை மீண்டும் சரிபார்ப்பது",
      "summary": "Customer சில வாரங்கள் கழித்து திரும்ப வந்தால், Quote-ல் உள்ள costs-ஐ இன்றைய Purchase விலைகளுடன் ஒப்பிடுங்கள்.",
      "steps": [
        "“Estimate” Tab-ஐ open செய்யுங்கள்.",
        "“Re-check today's prices” கிளிக் செய்யுங்கள்.",
        "எந்த items விலை மாறியது, அது உங்கள் Margin-ஐ எப்படி பாதிக்கிறது என்று படியுங்கள்.",
        "அதிகம் மாறிய item highlight ஆகும். பொதுவாக அது Pipe தான்.",
        "புதிய costs-ஐ வைத்துக்கொள்ள “Update quote costs to today's prices” கிளிக் செய்யுங்கள்.",
        "ஒவ்வொரு check-ம் தேதி, யார் check செய்தார், Margin உடன் பதிவில் இருக்கும்."
      ],
      "tips": [
        "விற்பனை விலைகள் எப்போதும் மாறாது. Quotation-ல் உள்ள costs மட்டுமே update ஆகும்.",
        "Margin உங்கள் minimum-க்கு கீழ் போனால், அனுப்புவதற்கு முன் Quotation-க்கு மீண்டும் Approval தேவை."
      ]
    },
    "quotations-edit-lines": {
      "title": "அளவுகள் மற்றும் rates-ஐ மாற்றுவது",
      "summary": "BOQ lines-ஐ update செய்து, Save செய்வதற்கு முன் புதிய மொத்தத்தை சரிபார்க்கவும்.",
      "steps": [
        "மாற்ற வேண்டிய line-ஐ Search செய்யுங்கள்.",
        "புதிய Quantity-ஐ டைப் செய்யுங்கள்.",
        "உங்கள் சொந்த விலையை வைக்க Supply rate மேல் டைப் செய்யுங்கள்.",
        "Quantity உள்ள lines-ஐ மட்டும் பார்க்க இதை tick செய்யுங்கள்.",
        "புதிய Grand total-ஐ சரிபார்க்கவும்.",
        "“Save changes” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "ஏற்கனவே அனுப்பிவிட்டீர்களா? Quotation page-ல் “Revise” பயன்படுத்துவது நல்லது, அனுப்பிய version பதிவில் இருக்கும்."
      ]
    },
    "quotations-edit-add-items": {
      "title": "ஒரு item அல்லது free-text line சேர்ப்பது",
      "summary": "Item master-ல் இருந்து items சேருங்கள், அல்லது master-ல் இல்லாத வேலைக்கு ஒரு line சேருங்கள்.",
      "steps": [
        "Item master-ல் Search செய்து item-ஐ தேர்ந்தெடுங்கள்.",
        "வேறு எதற்கும் “Add free-text line” கிளிக் செய்யுங்கள்.",
        "Free-text lines-க்கு description மற்றும் rates தேவை.",
        "“Save changes” கிளிக் செய்யுங்கள்."
      ]
    },
    "quotations-edit-pricing": {
      "title": "Markup, discount அல்லது GST-ஐ மாற்றுவது",
      "summary": "Markup-ஐ மாற்றுங்கள், discount கொடுங்கள் அல்லது GST-ஐ மாற்றுங்கள், அதன் விளைவை உடனே பாருங்கள்.",
      "steps": [
        "சமீபத்திய Purchase cost மேல் உள்ள Markup-ஐ மாற்றுங்கள்.",
        "புதிய Markup-ல் எல்லா lines-க்கும் மீண்டும் விலை போட இதை கிளிக் செய்யுங்கள்.",
        "ஒப்புக்கொண்டிருந்தால் discount சதவீதத்தை டைப் செய்யுங்கள்.",
        "GST சதவீதத்தை சரிபார்க்கவும்.",
        "Grand total மற்றும் Margin-ஐ சரிபார்க்கவும்."
      ],
      "tips": [
        "பெரிய discount Margin-ஐ policy-க்கு கீழ் தள்ளி Approval தேவைப்படலாம்."
      ]
    },
    "quotations-print": {
      "title": "Quotation-ஐ Print செய்வது அல்லது PDF-ஆக Save செய்வது",
      "summary": "Print copy-ஐ சரிபார்த்து, Print செய்யுங்கள் அல்லது அனுப்ப PDF-ஆக Save செய்யுங்கள்.",
      "steps": [
        "Letterhead, BOQ lines மற்றும் terms-ஐ சரிபார்க்கவும்.",
        "மேலே உள்ள “Print or save PDF” கிளிக் செய்யுங்கள்.",
        "Excel வேண்டுமா? “Download Excel” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Costs, suppliers மற்றும் Margins ஒருபோதும் print ஆகாது."
      ]
    },
    "quotations-download-excel": {
      "title": "Quotation-ஐ Excel-ல் Download செய்வது",
      "summary": "அனுப்ப அல்லது edit செய்ய BOQ-ஐ உங்கள் வழக்கமான Excel format-ல் பெறுங்கள்.",
      "steps": [
        "“Download Excel” கிளிக் செய்யுங்கள்.",
        "File-ல் BOQ ref, description, qty, rates மற்றும் amounts இருக்கும்.",
        "Costs மற்றும் Margins ஒருபோதும் file-ல் இருக்காது."
      ]
    },
    "boq-import-upload": {
      "title": "Consultant-ன் Excel BOQ-ஐ Upload செய்வது",
      "summary": "Customer மற்றும் Excel file-ஐ தேர்ந்தெடுங்கள், rows படிக்கப்பட்டு match செய்யப்படும்.",
      "steps": [
        "இந்த Quotation எந்த Customer-க்கு என்று தேர்ந்தெடுங்கள்.",
        "Project பெயரை டைப் செய்யுங்கள்.",
        "உங்களுக்கு வந்த Excel அல்லது CSV file-ஐ தேர்ந்தெடுங்கள்.",
        "“Read BOQ and match items” கிளிக் செய்யுங்கள்.",
        "அடுத்து, எதுவும் Save ஆவதற்கு முன் matches-ஐ நீங்கள் சரிபார்ப்பீர்கள்."
      ],
      "tips": [
        "File-ல் உள்ள எல்லா sheets-ம் அவற்றின் sections மற்றும் BOQ refs-உடன் படிக்கப்படும்."
      ]
    },
    "boq-import-pdf-photo": {
      "title": "PDF அல்லது photo-வில் இருந்து BOQ-ஐ Import செய்வது",
      "summary": "BOQ PDF-ஆகவோ காகிதத்திலோ வந்தால், PDF-ஐ Upload செய்யுங்கள் அல்லது அதை photo எடுங்கள்.",
      "steps": [
        "இந்த Quotation எந்த Customer-க்கு என்று தேர்ந்தெடுங்கள்.",
        "PDF-ஐ, அல்லது phone-ல் ஏற்கனவே உள்ள photo-வை தேர்ந்தெடுங்கள்.",
        "அல்லது “Take a photo” tap செய்து BOQ page-ஐ நேராக photo எடுங்கள்.",
        "“Read BOQ and match items” கிளிக் செய்து, document படிக்கப்படும் வரை காத்திருங்கள்.",
        "Quotation உருவாக்கும் முன் ஒவ்வொரு row-ஐயும் காகிதத்துடன் ஒப்பிட்டு சரிபார்க்கவும்."
      ],
      "tips": [
        "Excel அல்லது AutoCAD-ல் இருந்து export செய்த PDF-கள் உடனே படிக்கப்படும். Scan மற்றும் photo-க்கு document reading key தேவை, அதை Admin Settings, System-ல் சேர்ப்பார்.",
        "Photo-க்கு நல்ல வெளிச்சம், page தட்டையாக, முழு table-ம் படத்தில் வரும்படி எடுங்கள்."
      ]
    },
    "boq-import-review": {
      "title": "Matches-ஐ சரிபார்த்து Quotation உருவாக்குவது",
      "summary": "கவனிக்க வேண்டிய rows-ஐ சரி செய்து, Markup-ஐ அமைத்து, Draft Quotation-ஐ உருவாக்குங்கள்.",
      "steps": [
        "எத்தனை rows match ஆனது, எத்தனை சரிபார்க்க வேண்டும் என்று பாருங்கள்.",
        "கவனிக்க வேண்டிய rows-ஐ மட்டும் பார்க்க “To check” கிளிக் செய்யுங்கள்.",
        "சரியான item-ஐ தேர்ந்தெடுக்க row-ல் “Change” பயன்படுத்துங்கள்.",
        "Auto priced rows-க்கு Markup-ஐ அமைக்கவும்.",
        "இதை BOQ template-ஆகவும் வைத்துக்கொள்ள இதை tick செய்யுங்கள்.",
        "மொத்தத் தொகைகளை சரிபார்க்கவும்.",
        "“Create quotation” கிளிக் செய்யுங்கள். ஒரு Draft open ஆகும்."
      ],
      "tips": [
        "Match இல்லாத rows-க்கு கையால் விலை போட வேண்டும். வேண்டாத row-ஐ untick செய்யுங்கள்."
      ]
    },
    "followups-plan-day": {
      "title": "இன்று யாருக்கு call செய்ய வேண்டும் என்று பார்ப்பது",
      "summary": "தாமதமானவை மற்றும் இன்று செய்ய வேண்டியவற்றில் தொடங்கி, list-ல் கீழே போங்கள்.",
      "steps": [
        "எத்தனை calls தாமதம் அல்லது இன்று செய்ய வேண்டும் என்று பாருங்கள்.",
        "கவனம் செலுத்த “Overdue” அல்லது “Due today” கிளிக் செய்யுங்கள்.",
        "உங்களுடையதை மட்டும் பார்க்க “My quotations” தேர்ந்தெடுங்கள்.",
        "ஒவ்வொரு card-லும் மதிப்பு, கடைசி call மற்றும் அடுத்த தேதி தெரியும்."
      ]
    },
    "followups-log-call": {
      "title": "Follow-up call-ஐ பதிவு செய்வது",
      "summary": "Customer-க்கு Call அல்லது WhatsApp செய்து, அவர் சொன்னதையும் அடுத்த தேதியையும் குறித்து வையுங்கள்.",
      "steps": [
        "Customer-க்கு call செய்ய Phone number-ஐ தட்டுங்கள்.",
        "அல்லது தயாராக உள்ள WhatsApp reminder-ஐ அனுப்புங்கள்.",
        "“Log a call” கிளிக் செய்யுங்கள்.",
        "பேச்சு எப்படி போனது என்று தேர்ந்தெடுங்கள்.",
        "Customer சொன்னதை டைப் செய்யுங்கள்.",
        "அடுத்த Follow-up தேதியைக் கொடுங்கள்.",
        "“Log follow-up” கிளிக் செய்யுங்கள்."
      ]
    },
    "followups-close-won-lost": {
      "title": "Quotation-ஐ won அல்லது lost என்று குறிப்பது",
      "summary": "Customer முடிவு செய்ததும் Quotation-ஐ close செய்யுங்கள், அப்போது pipeline சரியாக இருக்கும்.",
      "steps": [
        "Customer Order கொடுத்தாரா? “Mark won” கிளிக் செய்து அவர்களின் PO-வை டைப் செய்யுங்கள்.",
        "வேலை கிடைக்கவில்லையா? “Mark lost”-ஐ open செய்யுங்கள்.",
        "காரணத்தை டைப் செய்யுங்கள், உதாரணமாக விலை அல்லது Project கைவிடப்பட்டது.",
        "Close செய்ய “Mark lost” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Business ஏன் கை நழுவுகிறது என்று Owner புரிந்துகொள்ள lost காரணங்கள் உதவும்."
      ]
    },
    "customers-find": {
      "title": "Customer-ஐ கண்டுபிடித்து அவர் எவ்வளவு தர வேண்டும் என்று பார்ப்பது",
      "summary": "பெயர், ஊர், Phone அல்லது GSTIN வைத்து Search செய்து, due Invoices மற்றும் net due-ஐ பாருங்கள்.",
      "steps": [
        "பெயர், ஊர், Phone அல்லது GSTIN வைத்து Search செய்யுங்கள்.",
        "யார் பணம் தர வேண்டும் என்று பார்க்க “With dues only” tick செய்யுங்கள்.",
        "Net due என்பது Credit notes மற்றும் Advances கழித்த பிறகு உள்ள தொகை.",
        "Customer-ஐ open செய்ய பெயரை கிளிக் செய்யுங்கள்."
      ]
    },
    "customers-add": {
      "title": "புதிய Customer-ஐ சேர்ப்பது",
      "summary": "GSTIN மற்றும் terms-உடன் Customer-ஐ ஒருமுறை உருவாக்குங்கள், பிறகு எல்லா Quotation-லும் பயன்படுத்துங்கள்.",
      "steps": [
        "“New customer” கிளிக் செய்யுங்கள்.",
        "Print-ல் வர வேண்டிய படி company பெயரை டைப் செய்யுங்கள்.",
        "Invoices-க்கான GSTIN-ஐ டைப் செய்யுங்கள்.",
        "Payment terms-ஐ நாட்களில் கொடுங்கள்.",
        "“Create customer” கிளிக் செய்யுங்கள்."
      ]
    },
    "customers-new-details": {
      "title": "Customer-ன் விவரங்களை நிரப்புவது",
      "summary": "பெயர், contact, GSTIN மற்றும் முகவரி, documents-ல் வர வேண்டிய படியே.",
      "steps": [
        "Company பெயரை டைப் செய்யுங்கள்.",
        "Customer, consultant அல்லது builder என்று தேர்ந்தெடுங்கள்.",
        "Calls மற்றும் WhatsApp-க்கான Phone number-ஐ டைப் செய்யுங்கள்.",
        "Quotations மற்றும் reminders-க்கான Email-ஐ டைப் செய்யுங்கள்.",
        "GSTIN-ஐ டைப் செய்யுங்கள்.",
        "Billing முகவரியை டைப் செய்யுங்கள்.",
        "“Create customer” கிளிக் செய்யுங்கள்."
      ]
    },
    "customers-new-credit": {
      "title": "Payment terms மற்றும் credit limit அமைப்பது",
      "summary": "Terms வைத்து Invoice due தேதிகள் அமையும்; அளவுக்கு மீறி supply செய்வதற்கு முன் credit limit உங்களை எச்சரிக்கும்.",
      "steps": [
        "பணம் கட்ட அவர்களுக்கு எத்தனை நாள் என்று டைப் செய்யுங்கள்.",
        "Credit limit கொடுங்கள், அல்லது limit வேண்டாம் என்றால் 0 என்று விடுங்கள்.",
        "Payment reminders அனுப்ப இதை tick செய்தபடியே விடுங்கள்.",
        "“Create customer” கிளிக் செய்யுங்கள்."
      ]
    },
    "customers-view-account": {
      "title": "Customer-ன் Quotations, Orders மற்றும் நிலுவையைப் பார்ப்பது",
      "summary": "Call செய்வதற்கு முன் அவர் எவ்வளவு தர வேண்டும், எது open-ஆக உள்ளது என்று சரிபார்க்கவும்.",
      "steps": [
        "Net due, Quotations மற்றும் Refills-ஐ ஒரே பார்வையில் பாருங்கள்.",
        "Open Invoices மற்றும் overdue தொகைகள் இங்கே list ஆகும்.",
        "அவருக்கான எல்லா Quote-களையும் பார்க்க “Quotations” open செய்யுங்கள்.",
        "அவருடைய bills-க்கு “Invoices and dues” open செய்யுங்கள்.",
        "பழைய rates-ஐ பார்க்க “Price history” open செய்யுங்கள்."
      ]
    },
    "customers-quote": {
      "title": "இந்த Customer-க்கு Quotation தொடங்குவது",
      "summary": "இந்த Customer ஏற்கனவே தேர்ந்தெடுக்கப்பட்ட நிலையில் புதிய Quotation-ஐ தொடங்குங்கள்.",
      "steps": [
        "“New quotation” கிளிக் செய்யுங்கள்.",
        "Customer ஏற்கனவே நிரப்பப்பட்டிருக்கும்.",
        "BOQ template-ஐ தேர்ந்தெடுத்து தொடருங்கள்."
      ]
    },
    "customers-edit-from-detail": {
      "title": "Customer-ன் விவரங்களை update செய்வது",
      "summary": "Phone, GSTIN, terms அல்லது credit limit-ஐ மாற்றுங்கள்.",
      "steps": [
        "“Edit customer” கிளிக் செய்யுங்கள்.",
        "பழைய விவரங்களை மாற்றுங்கள்.",
        "“Save changes” கிளிக் செய்யுங்கள்."
      ]
    },
    "customers-edit": {
      "title": "Contact, GSTIN அல்லது credit terms-ஐ update செய்வது",
      "summary": "Quotations, Invoices மற்றும் reminders சரியாக போக விவரங்களை சரியாக வையுங்கள்.",
      "steps": [
        "Phone number-ஐ update செய்யுங்கள்.",
        "GSTIN அவர்களின் Invoices-உடன் பொருந்துகிறதா என்று சரிபார்க்கவும்.",
        "ஒப்புக்கொண்டிருந்தால் Payment terms-ஐ மாற்றுங்கள்.",
        "Credit limit-ஐ மாற்றுங்கள்.",
        "இனி சேவை செய்யாத Customer-ஐ மறைக்க “Active”-ஐ untick செய்யுங்கள்.",
        "“Save changes” கிளிக் செய்யுங்கள்."
      ]
    },
    "customers-reminders-inactive": {
      "title": "Reminders-ஐ நிறுத்துவது அல்லது Customer-ஐ inactive ஆக்குவது",
      "summary": "தானியங்கி Payment reminders-ஐ நிறுத்துங்கள், அல்லது இனி சேவை செய்யாத Customer-ஐ மறையுங்கள்.",
      "steps": [
        "தானியங்கி Payment reminders-ஐ நிறுத்த untick செய்யுங்கள்.",
        "புதிய Quotations-ல் வராமல் மறைக்க “Active”-ஐ untick செய்யுங்கள்.",
        "“Save changes” கிளிக் செய்யுங்கள்."
      ]
    },
    "boq-quote-from-template": {
      "title": "Template-ல் இருந்து Quotation தொடங்குவது",
      "summary": "சரியான standard BOQ-ஐ கண்டுபிடித்து அதை வைத்து Quotation-ஐ தொடங்குங்கள்.",
      "steps": [
        "Templates system வாரியாக பிரிக்கப்பட்டுள்ளன. உங்களுக்கு தேவையானதை கண்டுபிடியுங்கள்.",
        "“Quote with this” கிளிக் செய்யுங்கள்.",
        "Customer-ஐ தேர்ந்தெடுத்து, “Next” கிளிக் செய்யுங்கள்."
      ]
    },
    "boq-template-create": {
      "title": "புதிய BOQ template உருவாக்குவது",
      "summary": "Standard lines-ஐ ஒருமுறை Save செய்து, இதே போன்ற எல்லா வேலைகளிலும் மீண்டும் பயன்படுத்துங்கள்.",
      "steps": [
        "“New template” கிளிக் செய்யுங்கள்.",
        "Sales எளிதாக தேர்ந்தெடுக்கும்படி பெயர் வையுங்கள்.",
        "Item master-ல் இருந்து ஒவ்வொரு item-ஐயும் சேருங்கள்.",
        "“Save template” கிளிக் செய்யுங்கள்."
      ]
    },
    "boq-template-browse": {
      "title": "Template-ல் என்ன உள்ளது என்று பார்ப்பது",
      "summary": "Template-ஐ open செய்து அதன் lines, இணைந்த items மற்றும் default அளவுகளைப் பாருங்கள்.",
      "steps": [
        "Open செய்ய template பெயரை கிளிக் செய்யுங்கள்.",
        "ஒவ்வொரு line-லும் item, unit மற்றும் supply rate தெரியும்.",
        "Free text lines-க்கு ஒவ்வொரு Quotation-லும் கையால் விலை போட வேண்டும்."
      ]
    },
    "boq-template-build": {
      "title": "புதிய BOQ template-ஐ உருவாக்குவது",
      "summary": "Template-க்கு பெயர் வைத்து, sections மற்றும் items சேர்த்து, Quote செய்ய Save செய்யுங்கள்.",
      "steps": [
        "தெளிவான template பெயரை டைப் செய்யுங்கள்.",
        "System-ஐ தேர்ந்தெடுங்கள், உதாரணமாக Sprinkler.",
        "Section பெயரை டைப் செய்யுங்கள், உதாரணமாக Pump house.",
        "Item master-ல் Search செய்து items சேருங்கள்.",
        "Labour அல்லது extras-க்கு ஒரு free text line சேருங்கள்.",
        "எப்போதும் தேவைப்படாவிட்டால் default quantity-ஐ 0-ல் விடுங்கள்.",
        "“Save template” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "இணைந்த lines-க்கு சமீபத்திய Purchase cost-ல் இருந்து தானாக விலை வரும்."
      ]
    },
    "boq-template-sections": {
      "title": "Lines-ஐ sections-ஆக பிரிப்பது",
      "summary": "Consultant-ன் BOQ-ல் உள்ளது போல, Pump house அல்லது Yard piping போன்ற sections-ன் கீழ் lines-ஐ பிரியுங்கள்.",
      "steps": [
        "அதன் lines-ஐ சேர்ப்பதற்கு முன் section பெயரை டைப் செய்யுங்கள்.",
        "அந்த section-க்கான items-ஐ சேருங்கள்.",
        "Labour அல்லது extras-க்கு ஒரு free text line சேருங்கள்.",
        "Painting, Cabling, Testing, Manpower மற்றும் Transport-ஐ தனி section-ஆக சேர்க்க “Add installation and commissioning” கிளிக் செய்யுங்கள்.",
        "“Save template” கிளிக் செய்யுங்கள்."
      ]
    },
    "boq-template-quote": {
      "title": "இந்த template-ல் இருந்து Quotation தொடங்குவது",
      "summary": "புதிய Quotation-க்கு இந்த template-ன் lines-ஐ பயன்படுத்துங்கள்.",
      "steps": [
        "“New quotation” கிளிக் செய்யுங்கள்.",
        "இந்த template ஏற்கனவே தேர்ந்தெடுக்கப்பட்டிருக்கும்.",
        "Customer-ஐ தேர்ந்தெடுத்து, “Next” கிளிக் செய்யுங்கள்."
      ]
    },
    "boq-template-edit-copy": {
      "title": "Template-ஐ edit அல்லது copy செய்வது",
      "summary": "Lines-ஐ மாற்றுங்கள், அல்லது இதே போன்ற BOQ-க்கு தொடக்கமாக duplicate செய்யுங்கள்.",
      "steps": [
        "Lines-ஐ மாற்ற “Edit template” கிளிக் செய்யுங்கள்.",
        "இதே போன்ற template தொடங்க “Duplicate” கிளிக் செய்யுங்கள்.",
        "இனி பயன்படுத்தவில்லையா? “More actions”-ல் இருந்து Deactivate செய்யுங்கள்."
      ]
    },
    "boq-template-link-items": {
      "title": "Free text lines-ஐ items-உடன் இணைப்பது",
      "summary": "இணைந்த lines Quotations-க்கு cost, Stock மற்றும் budget-ஐ கொண்டு வரும்; மிக நெருக்கமான items-ஐ CRM பரிந்துரைக்கும்.",
      "steps": [
        "“Link lines to items” கிளிக் செய்யுங்கள். தெளிவான matches ஏற்கனவே தேர்ந்தெடுக்கப்பட்டிருக்கும்; ஒவ்வொன்றையும் சரிபார்க்கவும், வேறு ஒன்றைத் தேர்ந்தெடுங்கள், code டைப் செய்யுங்கள், அல்லது அந்த line-ல் இருந்து புதிய item உருவாக்குங்கள், பிறகு “Save links” கிளிக் செய்யுங்கள்."
      ]
    },
    "boq-template-edit": {
      "title": "Template-ல் உள்ள lines-ஐ மாற்றுவது",
      "summary": "Lines-ஐ சேர்க்கவும் அல்லது நீக்கவும், template-ஐ update-ஆக வையுங்கள்.",
      "steps": [
        "Item master-ல் இருந்து புதிய item சேருங்கள்.",
        "தேவைப்பட்டால் default அளவுகளை மாற்றுங்கள்.",
        "புதிய Quotations-ல் வராமல் மறைக்க “Active”-ஐ untick செய்யுங்கள்.",
        "“Save template” கிளிக் செய்யுங்கள்."
      ]
    },
    "boq-template-rename": {
      "title": "Template பெயரை அல்லது அதன் system-ஐ மாற்றுவது",
      "summary": "Sales சரியானதை தேர்ந்தெடுக்க template பெயர்களை தெளிவாக வையுங்கள்.",
      "steps": [
        "Template பெயரை மாற்றுங்கள்.",
        "தவறான system-ல் போட்டிருந்தால் system-ஐ மாற்றுங்கள்.",
        "“Save template” கிளிக் செய்யுங்கள்."
      ]
    },
    "orders-pending-lines": {
      "title": "இன்னும் Delivery செய்ய வேண்டியதைப் பார்ப்பது",
      "summary": "Delivery ஆகாத எல்லா PO lines-ம் ஒரே list-ல், தாமதமான lines சிவப்பில்.",
      "steps": [
        "Pending lines, overdue lines மற்றும் pending மதிப்பைப் பாருங்கள்.",
        "“Pending delivery lines” கிளிக் செய்யுங்கள்.",
        "Customer அல்லது Project வைத்து Filter செய்யுங்கள்.",
        "சிவப்பு rows எதிர்பார்த்த தேதியைத் தாண்டியவை. இவற்றை முதலில் Delivery செய்யுங்கள்."
      ]
    },
    "orders-find": {
      "title": "Customer order-ஐ கண்டுபிடிப்பது",
      "summary": "Order number, PO number அல்லது Customer வைத்து Search செய்து Order-ஐ open செய்யுங்கள்.",
      "steps": [
        "Order, PO number அல்லது Customer வைத்து Search செய்யுங்கள்.",
        "ஒவ்வொரு Order-லும் எவ்வளவு Delivery ஆனது என்று bar காட்டும்.",
        "Open செய்ய Order number-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "orders-record-po": {
      "title": "Customer PO-வை பதிவு செய்வது",
      "summary": "Line by line Delivery-ஐ track செய்ய Customer purchase order-ஐ டைப் செய்யுங்கள்.",
      "steps": [
        "“New order” கிளிக் செய்யுங்கள்.",
        "Lines load ஆக won ஆன Quotation-ஐ தேர்ந்தெடுங்கள்.",
        "Customer-ன் PO number-ஐ டைப் செய்யுங்கள்.",
        "“Create order” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Quotation-ஐ won என்று குறித்தாலே Order தானாக உருவாகும், அதனால் இது அரிதாகவே தேவைப்படும்."
      ]
    },
    "orders-new-from-quote": {
      "title": "Won ஆன Quotation-ல் இருந்து Order உருவாக்குவது",
      "summary": "Quotation-ன் lines மற்றும் rates-ஐ load செய்து, PO விவரங்களைச் சேருங்கள்.",
      "steps": [
        "Won ஆன Quotation-ஐ தேர்ந்தெடுங்கள். அதன் items மற்றும் rates உடனே load ஆகும்.",
        "Customer-ன் GSTIN-ஐ சரிபாருங்கள். Customer-க்கு இன்னும் GSTIN இல்லையென்றால், PO-வில் உள்ளதை டைப் செய்யுங்கள்; அது Customer-ல் சேமிக்கப்படும்.",
        "Customer-ன் PO number-ஐ டைப் செய்யுங்கள். இது கட்டாயம்; இதே Customer-க்கு ஏற்கனவே பயன்படுத்திய PO number ஏற்கப்படாது.",
        "PO date-ஐ கொடுங்கள். இதுவும் கட்டாயம்.",
        "ஒவ்வொரு line-லும் Customer-ன் part number-ஐ, அவர்களின் PO-வில் உள்ளபடி டைப் செய்யுங்கள். இது Invoice மற்றும் Delivery challan-ல் print ஆகும்.",
        "எதிர்பார்க்கும் Delivery தேதியைக் கொடுங்கள்.",
        "“Create order” கிளிக் செய்யுங்கள்."
      ]
    },
    "orders-salesperson": {
      "title": "Salesperson-ஐ தேர்ந்தெடுக்க",
      "summary": "Report-களை Salesperson வாரியாக பார்க்க, இந்த Order-ஐ ஒரு Salesperson-க்கு வரவு வையுங்கள். இது கட்டாயம் இல்லை.",
      "steps": [
        "Salesperson-ஐ தேர்ந்தெடுங்கள். Quotation-இலிருந்து வரும் Order, அந்த Quotation-இன் Salesperson-உடன் தொடங்கும்.",
        "Create order-ஐ கிளிக் செய்யுங்கள். இந்த Order-இன் Proforma மற்றும் Invoice-களும் அதே Salesperson-ஐ எடுத்துக்கொள்ளும்."
      ],
      "tips": [
        "Quotation, Proforma, Invoice, Cash bill மற்றும் AMC contract-களிலும் இதே Salesperson field உள்ளது. யாரும் விற்கவில்லை என்றால் Not set என்றே விடுங்கள்.",
        "பின்னர் மாற்ற, Order-ஐ திறந்து Salesperson-இன் கீழ் உள்ள Change-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "orders-new-manual": {
      "title": "Customer PO-வை கையால் டைப் செய்வது",
      "summary": "Quotation இல்லாத Orders-க்கு, lines-ஐ நீங்களே டைப் செய்யுங்கள்.",
      "steps": [
        "Customer-ஐ தேர்ந்தெடுங்கள்.",
        "Customer-ன் PO number-ஐ டைப் செய்யுங்கள்.",
        "Item code அல்லது பெயர், quantity மற்றும் rate-ஐ டைப் செய்யுங்கள்.",
        "ஒவ்வொரு கூடுதல் item-க்கும் “Add line” கிளிக் செய்யுங்கள்.",
        "“Create order” கிளிக் செய்யுங்கள்."
      ]
    },
    "orders-po-acceptance": {
      "title": "Customer PO-ஐ check செய்து Order acceptance அனுப்புங்கள்",
      "summary": "Sales அல்லது Accounts Customer PO-ஐ upload செய்து Order-உடன் check செய்கிறார்கள், பிறகு Sales Order acceptance அனுப்புகிறார். அதன் பிறகு தான் Order “What to buy”-ல் கணக்கில் வரும்.",
      "steps": [
        "இந்த card-ல் மூன்று படிகள்: PO copy, PO check, Order acceptance.",
        "Customer PO copy-ஐ (PDF அல்லது photo) upload செய்யுங்கள்.",
        "Customer PO-ல் உள்ளபடி GST இல்லாத PO value-ஐ type செய்யுங்கள்.",
        "எல்லா check-களையும் tick செய்து “Mark PO checked” click செய்யுங்கள். PO value Order-இலிருந்து வேறுபட்டால் note எழுதுங்கள், Owner approve செய்வார்.",
        "Print செய்ய அல்லது PDF-ஆக save செய்ய Order acceptance-ஐ திறங்கள்.",
        "Customer-க்கு Email செய்யுங்கள், அல்லது WhatsApp / நேரில் அனுப்பியதாக mark செய்யுங்கள்."
      ],
      "tips": [
        "இந்த படிக்கு முன் போட்ட Order-கள் ஏற்கனவே “What to buy”-ல் கணக்கில் வரும்.",
        "Order acceptance அனுப்பிய பிறகு PO copy-ஐ Owner மட்டுமே நீக்க முடியும்."
      ]
    },
    "orders-record-delivery": {
      "title": "பகுதி Delivery-ஐ பதிவு செய்வது",
      "summary": "Material Site-க்கு கிளம்பும்போது, என்ன அனுப்பப்பட்டது என்று டைப் செய்யுங்கள், Challan உருவாகும்.",
      "steps": [
        "இன்னும் அனுப்ப வேண்டியதை “Pending” காட்டும்.",
        "“Record delivery” கிளிக் செய்யுங்கள்.",
        "Challan தேதியை சரிபார்க்கவும்.",
        "வண்டி number-ஐ டைப் செய்யுங்கள்.",
        "Site-ல் யார் வாங்குவார் என்று டைப் செய்யுங்கள்.",
        "ஒவ்வொரு quantity-யையும் இப்போது அனுப்புவதற்கு மாற்றுங்கள். விட வேண்டுமென்றால் 0 போடுங்கள்.",
        "“Record delivery” கிளிக் செய்யுங்கள். “Deliveries”-ல் இருந்து Challan-ஐ Print செய்யுங்கள்."
      ],
      "tips": [
        "Delivery entry இல்லாமல் Store-ல் இருந்து எதுவும் வெளியே போகாது. Line status “Pending”-ல் இருந்து “Partial”, பிறகு “Delivered” ஆக மாறும்."
      ]
    },
    "orders-update-line": {
      "title": "ஒரு line-ன் Status அல்லது எதிர்பார்க்கும் தேதியை update செய்வது",
      "summary": "யாருக்கும் ஆச்சரியம் இல்லாமல் இருக்க, line-ஐ in transit என்று குறியுங்கள் அல்லது எதிர்பார்க்கும் தேதியை மாற்றுங்கள்.",
      "steps": [
        "சிவப்பு rows தாமதமானவை. அவற்றை முதலில் update செய்யுங்கள்.",
        "Line-ல் “Update” கிளிக் செய்யுங்கள்.",
        "Status-ஐ தேர்ந்தெடுங்கள், உதாரணமாக “In transit”.",
        "புதிய எதிர்பார்க்கும் தேதியைக் கொடுத்து, “Save line” கிளிக் செய்யுங்கள்."
      ]
    },
    "orders-print-challan": {
      "title": "Delivery challan-ஐ Print செய்வது",
      "summary": "ஒவ்வொரு Delivery-க்கும் வண்டியுடன் அனுப்ப தனி Challan உண்டு.",
      "steps": [
        "“Deliveries” Tab-ஐ open செய்யுங்கள்.",
        "ஒவ்வொரு row-ம் ஒரு Challan, அதன் வண்டி மற்றும் வாங்குபவருடன்.",
        "Challan number-ஐ கிளிக் செய்து, பிறகு “Print challan” கிளிக் செய்யுங்கள்."
      ]
    },
    "orders-raise-invoice": {
      "title": "Delivery ஆன items-க்கு Invoice போடுவது",
      "summary": "Delivery ஆகி இன்னும் Invoice போடாதவற்றுக்கு bill போடுங்கள், Advances-ஐயும் பதிவு செய்யுங்கள்.",
      "steps": [
        "ஒவ்வொரு line-லும் “Delivered”-ஐ “Invoiced”-உடன் ஒப்பிடுங்கள்.",
        "“Create invoice” கிளிக் செய்யுங்கள். Delivery ஆன அளவுகள் தானாக நிரப்பப்படும்.",
        "என்ன bill ஆனது என்று பார்க்க “Invoices and advances” open செய்யுங்கள்.",
        "இந்த PO-க்கு வந்த Advances இங்கே list ஆகும்.",
        "Customer Advance கொடுத்தாரா? “Record advance” கிளிக் செய்யுங்கள்."
      ]
    },
    "orders-record-return": {
      "title": "Customer return-ஐ பதிவு செய்வது",
      "summary": "Customer material-ஐ திருப்பி அனுப்பினால், Credit note உருவாக அதைப் பதிவு செய்யுங்கள்.",
      "steps": [
        "“Record return” கிளிக் செய்யுங்கள்.",
        "எத்தனை திரும்பி வந்தது, ஏன் என்று டைப் செய்து, Post செய்யுங்கள்.",
        "அதன் Credit notes-ஐ பார்க்க “Returns” Tab-ஐ open செய்யுங்கள்.",
        "திரும்பி வந்த அளவுகள் மாற்றுப் பொருள் அனுப்ப மீண்டும் pending ஆகும்."
      ]
    },
    "orders-challan-print": {
      "title": "Delivery challan-ஐ Print செய்வது",
      "summary": "இரண்டு copy Print செய்யுங்கள்: ஒன்று Site-க்கு, கையெழுத்திட்ட ஒன்று உங்கள் file-க்கு.",
      "steps": [
        "Customer, PO number, வண்டி மற்றும் அளவுகளை சரிபார்க்கவும்.",
        "மேலே உள்ள “Print challan” கிளிக் செய்யுங்கள்.",
        "Duplicate copy-ல் Site-ல் கையெழுத்து வாங்கி file செய்யுங்கள்."
      ]
    },
    "orders-challan-check": {
      "title": "இந்த Challan-ல் என்ன போனது என்று பார்ப்பது",
      "summary": "இந்த ஒரு dispatch-ல் அனுப்பிய items, HSN codes மற்றும் அளவுகளைப் பாருங்கள்.",
      "steps": [
        "ஒவ்வொரு row-ம் இந்த dispatch-ல் அனுப்பிய ஒரு item.",
        "அளவுகள் Store-ல் இருந்து வெளியே போனவை, முழு PO அல்ல.",
        "இன்னும் pending என்ன என்று பார்க்க “Back to the order” கிளிக் செய்யுங்கள்."
      ]
    },
    "returns-customer-new": {
      "title": "Customer return-ஐ பதிவு செய்வது",
      "summary": "பொருட்கள் supply ஆன Order அல்லது Invoice-ல் இருந்து தொடங்குங்கள்.",
      "steps": [
        "“Customer return” கிளிக் செய்யுங்கள்.",
        "பொருட்கள் Delivery ஆன Order-ஐ தேர்ந்தெடுங்கள். அதன் items உடனே open ஆகும்."
      ]
    },
    "returns-find": {
      "title": "Credit note அல்லது Debit note-ஐ கண்டுபிடிப்பது",
      "summary": "Customer மற்றும் Vendor returns இடையே மாறி, number அல்லது party வைத்து Search செய்யுங்கள்.",
      "steps": [
        "Customer returns என்பவை Customers-க்கான Credit notes.",
        "Returns to vendor என்பவை suppliers-க்கான Debit notes.",
        "Note number, party அல்லது bill number வைத்து Search செய்யுங்கள்.",
        "Open செய்ய ஒரு note-ஐ கிளிக் செய்யுங்கள்."
      ]
    },
    "returns-vendor-start": {
      "title": "பொருட்களை Vendor-க்கு திருப்பி அனுப்புவது",
      "summary": "பொருட்கள் வந்த Vendor bill-ல் இருந்து Debit note-ஐ தொடங்குங்கள்.",
      "steps": [
        "“Return to vendor” கிளிக் செய்யுங்கள்.",
        "பொருட்கள் வந்த Vendor bill-ஐ தேர்ந்தெடுங்கள்.",
        "“Next: choose items” கிளிக் செய்யுங்கள்."
      ]
    },
    "returns-new-pick": {
      "title": "Order அல்லது Invoice-ஐ தேர்ந்தெடுப்பது",
      "summary": "பொருட்களுக்கு இன்னும் bill போடவில்லை என்றால் Order-ஐ, bill போட்டிருந்தால் Invoice-ஐ பயன்படுத்துங்கள்.",
      "steps": [
        "இன்னும் bill போடவில்லையா? Order-ஐ தேர்ந்தெடுங்கள்.",
        "ஏற்கனவே bill போட்டாச்சா? அதற்கு பதில் Invoice-ஐ தேர்ந்தெடுங்கள். தேர்ந்தெடுத்தவுடன் items open ஆகும்."
      ]
    },
    "returns-new-items": {
      "title": "திரும்பி வரும் items-ஐ டைப் செய்வது",
      "summary": "அளவுகள், காரணம் மற்றும் ஒவ்வொரு item-ம் Stock-க்கு திரும்புமா என்று அமைக்கவும்.",
      "steps": [
        "காரணத்தைத் தேர்ந்தெடுங்கள், உதாரணமாக போகும் வழியில் சேதம்.",
        "எத்தனை திரும்பி வந்தது என்று டைப் செய்யுங்கள். மற்றவற்றை 0-ல் விடுங்கள்.",
        "அது Stock-க்கு திரும்புமா இல்லையா என்று தேர்ந்தெடுங்கள்.",
        "GST உட்பட Credit note மொத்தத்தை சரிபார்க்கவும்.",
        "பிறகு முடிக்க “Save draft” செய்யுங்கள்.",
        "Credit note உருவாக்க “Save and post” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "பொருட்களை இலவசமாக மாற்றிக் கொடுத்து credit கொடுக்கவில்லை என்றால் rate-ஐ 0 என்று வையுங்கள்."
      ]
    },
    "returns-post-credit-note": {
      "title": "Draft Credit note-ஐ சரிபார்த்து Post செய்வது",
      "summary": "நீங்கள் Post செய்யும் வரை Order, Stock அல்லது Customer account-ல் எதுவும் மாறாது.",
      "steps": [
        "Items, அளவுகள் மற்றும் GST-ஐ சரிபார்க்கவும்.",
        "Credit மொத்தத்தை சரிபார்க்கவும்.",
        "ஏதாவது தவறா? “Edit draft” கிளிக் செய்யுங்கள்.",
        "“Post credit note” கிளிக் செய்யுங்கள். Number final ஆகிவிடும்."
      ]
    },
    "returns-adjust-credit-note": {
      "title": "Credit note-ஐ Invoice-க்கு எதிராக adjust செய்வது",
      "summary": "Customer-ன் ஒரு Invoice-ல் அவர் தர வேண்டிய தொகையைக் குறைக்க credit-ஐ பயன்படுத்துங்கள்.",
      "steps": [
        "Balance credit என்பது இன்னும் adjust செய்ய வேண்டிய தொகை.",
        "எந்த open Invoice-க்கு எதிராக adjust செய்வது என்று தேர்ந்தெடுங்கள்.",
        "Adjust செய்ய வேண்டிய தொகையை சரிபார்க்கவும்.",
        "“Adjust against invoice” கிளிக் செய்யுங்கள்.",
        "Customer-க்கு அனுப்ப “Print credit note” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "எதுவும் adjust செய்யாவிட்டாலும், credit Customer-ன் net due-ஐ குறைக்கும்."
      ]
    },
    "returns-edit-draft": {
      "title": "Draft Customer return-ஐ மாற்றுவது",
      "summary": "அளவுகள், காரணம் அல்லது இணைந்த Invoice-ஐ சரி செய்து, Post செய்யுங்கள்.",
      "steps": [
        "Original Invoice இருந்தால் அதை link செய்யுங்கள்.",
        "திரும்பி வரும் quantity-ஐ சரி செய்யுங்கள்.",
        "புதிய credit மொத்தத்தை சரிபார்க்கவும்.",
        "எல்லாம் சரியானதும் “Save and post” கிளிக் செய்யுங்கள்."
      ]
    },
    "returns-edit-reason": {
      "title": "காரணம் அல்லது return தேதியை மாற்றுவது",
      "summary": "Post செய்வதற்கு முன், பொருட்கள் ஏன், எப்போது திரும்பி வந்தன என்பதை சரி செய்யுங்கள்.",
      "steps": [
        "பொருட்கள் திரும்பி வந்த தேதியைக் கொடுங்கள்.",
        "காரணத்தைத் தேர்ந்தெடுங்கள்.",
        "“Save draft” கிளிக் செய்யுங்கள்."
      ]
    },
    "returns-print-credit-note": {
      "title": "Credit note-ஐ Print அல்லது Save செய்வது",
      "summary": "Credit note-ஐ Print செய்யுங்கள் அல்லது அனுப்ப PDF-ஆக Save செய்யுங்கள்.",
      "steps": [
        "Customer, original Invoice மற்றும் items-ஐ சரிபார்க்கவும்.",
        "மேலே உள்ள “Print or save PDF” கிளிக் செய்யுங்கள்.",
        "Customer-ன் statement-உடன் PDF-ஐ அவருக்கு அனுப்புங்கள்."
      ]
    },
    "returns-credit-note-gst": {
      "title": "Credit note-ல் GST-ஐ சரிபார்ப்பது",
      "summary": "Original Invoice-ல் உள்ள அதே rates-ல் Credit note GST-ஐ reverse செய்யும்.",
      "steps": [
        "Original Invoice number மற்றும் தேதியை சரிபார்க்கவும்.",
        "ஒவ்வொரு line-லும் GST rate-ஐ சரிபார்க்கவும்.",
        "மொத்தம் Customer-உடன் ஒப்புக்கொண்டதுடன் பொருந்துகிறதா என்று சரிபார்க்கவும்."
      ]
    },
    "returns-vendor-pick-bill": {
      "title": "Vendor bill-ஐ தேர்ந்தெடுப்பது",
      "summary": "பொருட்கள் வந்த Post செய்யப்பட்ட bill-க்கு எதிராகவே returns எப்போதும் செய்யப்படும்.",
      "steps": [
        "Vendor bill-ஐ தேர்ந்தெடுங்கள். Post செய்யப்பட்ட bills மட்டுமே list ஆகும்.",
        "“Next: choose items” கிளிக் செய்யுங்கள்.",
        "அடுத்து, காரணம் மற்றும் திருப்பி அனுப்பும் அளவுகளை டைப் செய்வீர்கள்."
      ]
    },
    "returns-vendor-items": {
      "title": "திருப்பி அனுப்பும் items-ஐ டைப் செய்வது",
      "summary": "திருப்பி அனுப்பும் ஒவ்வொரு item-ன் quantity-ஐ கொடுத்து, Debit note-ஐ Post செய்யுங்கள்.",
      "steps": [
        "காரணத்தை டைப் செய்யுங்கள். அது Debit note-ல் print ஆகும்.",
        "எத்தனை திருப்பி அனுப்புகிறீர்கள் என்று டைப் செய்யுங்கள்.",
        "Debit note மொத்தத்தை சரிபார்க்கவும்.",
        "Debit note உருவாக்க “Save and post” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "இன்னும் Stock-ல் உள்ளதை மட்டுமே திருப்பி அனுப்ப முடியும்."
      ]
    },
    "returns-vendor-post": {
      "title": "Draft Debit note-ஐ சரிபார்த்து Post செய்வது",
      "summary": "நீங்கள் Post செய்தால் மட்டுமே Stock மற்றும் Vendor balance மாறும்.",
      "steps": [
        "Debit மொத்தத்தை சரிபார்க்கவும்.",
        "மாற்றம் தேவையா? “Edit draft” கிளிக் செய்யுங்கள்.",
        "“Post debit note” கிளிக் செய்யுங்கள். Number final ஆகிவிடும்."
      ]
    },
    "returns-vendor-adjust": {
      "title": "Debit note-ஐ Vendor bill-க்கு எதிராக adjust செய்வது",
      "summary": "Vendor-ன் கட்டப்படாத ஒரு bill-ல் நீங்கள் தர வேண்டிய தொகையைக் குறையுங்கள்.",
      "steps": [
        "Balance என்பது இன்னும் adjust செய்ய வேண்டிய தொகை.",
        "எந்த Vendor bill-க்கு எதிராக adjust செய்வது என்று தேர்ந்தெடுங்கள்.",
        "தொகையை சரிபார்க்கவும்.",
        "“Adjust against vendor bill” கிளிக் செய்யுங்கள்.",
        "Vendor-க்கு அனுப்ப “Print debit note” கிளிக் செய்யுங்கள்."
      ]
    },
    "returns-vendor-edit-draft": {
      "title": "Draft Vendor return-ஐ மாற்றுவது",
      "summary": "காரணம் அல்லது அளவுகளை சரி செய்து, Debit note-ஐ Post செய்யுங்கள்.",
      "steps": [
        "பொருட்கள் திருப்பி அனுப்பப்பட்ட தேதியை சரிபார்க்கவும்.",
        "திருப்பி அனுப்பும் quantity-ஐ சரி செய்யுங்கள்.",
        "“Save draft” கிளிக் செய்யுங்கள், அல்லது தயாரானதும் “Save and post” கிளிக் செய்யுங்கள்."
      ]
    },
    "returns-vendor-edit-reason": {
      "title": "Debit note-ல் காரணத்தை மாற்றுவது",
      "summary": "காரணம் Debit note-ல் print ஆகும், அதனால் Vendor-க்கு புரியும்படி தெளிவாக எழுதுங்கள்.",
      "steps": [
        "Vendor-க்கு தெளிவான காரணத்தை டைப் செய்யுங்கள்.",
        "திருப்பி அனுப்பும் items மற்றும் அளவுகளை சரிபார்க்கவும்.",
        "“Save draft” கிளிக் செய்யுங்கள்."
      ]
    },
    "returns-vendor-print": {
      "title": "Debit note-ஐ Print அல்லது Save செய்வது",
      "summary": "திருப்பி அனுப்பும் பொருட்களுடன் அனுப்ப Debit note-ஐ Print செய்யுங்கள்.",
      "steps": [
        "Vendor, original bill மற்றும் items-ஐ சரிபார்க்கவும்.",
        "மேலே உள்ள “Print or save PDF” கிளிக் செய்யுங்கள்.",
        "பொருட்களுடன் ஒரு copy அனுப்புங்கள், ஒன்றை file-ல் வையுங்கள்."
      ]
    },
    "returns-vendor-print-check": {
      "title": "அனுப்புவதற்கு முன் Debit note-ஐ சரிபார்ப்பது",
      "summary": "Vendor bill, items மற்றும் GST சரியாக உள்ளதா என்று உறுதி செய்யுங்கள்.",
      "steps": [
        "Vendor bill number மற்றும் தேதியை சரிபார்க்கவும்.",
        "ஒவ்வொரு item, rate மற்றும் GST-ஐ சரிபார்க்கவும்.",
        "காரணம் தெளிவாக print ஆகியுள்ளதா என்று சரிபார்க்கவும்."
      ]
    },
    "customers-gstin-details": {
      "title": "GSTIN-இலிருந்து State, பெயர், Address நிரப்ப",
      "summary": "டைப் செய்யும்போதே GSTIN சரிபார்க்கப்படும், State, PAN அதிலிருந்து வரும்.",
      "steps": [
        "GSTIN டைப் செய்யுங்கள். தவறாக டைப் செய்த GSTIN உடனே காட்டப்படும்.",
        "முதல் இரண்டு இலக்கங்களில் இருந்து State நிரம்பும்.",
        "Settings-ல் GST lookup key இருந்தால், பதிவு செய்த பெயரும் Address-ம் GSTIN-க்கு கீழே தெரியும். அவற்றை நிரப்ப “Use these details” கிளிக் செய்யுங்கள்."
      ],
      "tips": [
        "Lookup ஒருபோதும் Save செய்வதை தடுக்காது. தோல்வியடைந்தால் விவரங்களை நீங்களே டைப் செய்யுங்கள்."
      ]
    }
  }
};
