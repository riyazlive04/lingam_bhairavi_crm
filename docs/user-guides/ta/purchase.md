# User Guide: Purchase

இந்த guide, supplier-களிடம் material வாங்கி supplier invoice-களை பதிவு செய்யும் staff-க்கானது (system role **purchase**).

உங்கள் entry-கள் ஏன் மிக முக்கியம்: **ஒவ்வொரு quotation விலையும் நீங்கள் enter செய்யும் purchase invoice-களிலிருந்துதான் வருகிறது.** 200 NB GI pipe-க்கு ஒரு supplier invoice-ஐ நீங்கள் enter செய்தால், அடுத்து 200 NB GI pipe உள்ள quotation அந்த rate-ஐ தானாகவே எடுத்துக்கொள்ளும். Invoice-கள் enter செய்யப்படவில்லை என்றால், ஒவ்வொரு quote-க்கும் sales மீண்டும் supplier-களுக்கு phone செய்ய வேண்டி வரும். இதைத்தான் owner நிறுத்த விரும்புகிறார் (kickoff meeting [04:35 to 05:00]).

## உங்கள் முதல் நாள்

1. https://lingam.sirahagents.com என்ற link-ஐ திறந்து, உங்கள் admin கொடுத்த email மற்றும் password-ஐ வைத்து login செய்யுங்கள். முதல் முறை, வேறு எதையும் செய்வதற்கு முன் உங்கள் சொந்த password-ஐ set செய்யுமாறு CRM கேட்கும்.
2. **Vendors**-ஐ திறந்து, உங்கள் வழக்கமான supplier-கள் GSTIN, phone, email மற்றும் payment terms உடன் list-ல் இருக்கிறார்களா என்று பாருங்கள்.
3. **Item & price master**-ஐ திறந்து, நீங்கள் அடிக்கடி வாங்கும் சில item-களை search செய்யுங்கள், உதாரணமாக "pipe ms 80". ஒவ்வொரு item-லும் size மற்றும் make-ஐ பாருங்கள்.
4. உங்கள் மேசையில் உள்ள சமீபத்திய supplier invoice ஒன்றை எடுத்து, கீழே உள்ள பகுதி 1-ஐ பின்பற்றி **Purchase invoices**-ல் enter செய்யுங்கள்.
5. அந்த item-ஐ மீண்டும் திறந்து, அதன் purchase history-ல் உங்கள் புதிய rate-ஐ பாருங்கள்.

### வழி கண்டுபிடிப்பது எப்படி
- உங்கள் வேலை menu-வின் **Buy** group-ல் உள்ளது: **Purchase orders**, **Purchase invoices**, **Vendors**, **Item & price master** மற்றும் **Stock**. நீங்கள் item-களையும் vendor-களையும் பார்க்கலாம்; master-களில் அவற்றை add அல்லது edit செய்வதை owner செய்வார், owner உங்களுக்கு அந்த access கொடுத்திருந்தால் மட்டும் நீங்கள் செய்யலாம். Purchase invoice-ல் வரும் புதிய item-கள் உங்களுக்காக இன்னும் add ஆகும். **Quotations** மற்றும் **BOQ templates** (**Sell**-ன் கீழ்), **Orders & delivery** மற்றும் **Returns** (**Deliver**-ன் கீழ்), **Projects** மற்றும் **Expenses** (**Projects & site**-ன் கீழ்) ஆகியவற்றையும் நீங்கள் பார்க்கலாம்.
- மேல் bar-ல் உள்ள **New** button ஒரே click-ல் **New expense**-ஐ தொடங்கும்.
- Phone-ல், கீழே உள்ள tab bar உங்களுக்கு **Home**, **Purchase orders**, **Purchase invoices** மற்றும் **Stock**-ஐ தரும். மற்ற எல்லாவற்றுக்கும் **More**-ஐ tap செய்யுங்கள்.

## 1. தினசரி வேலை

### Supplier (purchase) invoice வந்தவுடனே enter செய்வது
1. **Purchase invoices**-க்கு சென்று **New invoice**-ஐ கிளிக் செய்யுங்கள். (Vendor PO-க்கு எதிராக பொருட்கள் வந்திருந்தால், PO-விலிருந்து தொடங்குங்கள்: பகுதி 4-ஐ பாருங்கள்.)
2. Vendor-ஐ தேர்ந்தெடுங்கள் (search செய்ய டைப் செய்யுங்கள்). Vendor புதியவர் என்றால், name, GSTIN, phone, email, நாட்களில் payment terms மற்றும் categories உடன் அவரை create செய்யுங்கள்.
3. Invoice number மற்றும் invoice date-ஐ print செய்யப்பட்டது போலவே சரியாக enter செய்யுங்கள்.
4. **Project:** material ஒரு குறிப்பிட்ட site-க்கானது என்றால் project-ஐ தேர்ந்தெடுங்கள், அப்போதுதான் அது அந்த project-ன் cost-ல் சேரும். பொதுவான store stock என்றால் காலியாக விடுங்கள்.
5. Line-களை add செய்யுங்கள். Item-ஐ கண்டுபிடிக்க டைப் செய்யுங்கள், உதாரணமாக "pipe ms 80" என்று டைப் செய்தால் *Pipe MS 80 NB* வரும். Qty, rate (GST-க்கு முன்) மற்றும் GST %-ஐ enter செய்யுங்கள்.
   - Item கிடைக்கவில்லையா? Name, size (உதாரணமாக 65 NB, ½", M10), make (உதாரணமாக Ravel UL, Polycab, Safex) மற்றும் UOM உடன் புதிய item-ஆக add செய்யுங்கள்.
   - Make முக்கியம். Honeywell, Morley, System Sensor, Ravel, Glyptic, Edwards மற்றும் ASES (மற்றும் அவற்றின் UL version-கள்) வெவ்வேறு விலைகளுடன் கூடிய **வெவ்வேறு item-கள்**.
6. Paper invoice-உடன் total-களை சரிபார்த்து, draft-ஆக Save செய்யுங்கள்.
7. எல்லாம் சரியாக இருந்தால், invoice-ஐ **Post** செய்யுங்கள். Post செய்யும்போதுதான் விலைகளும் stock-ம் update ஆகும், இதை ஒரே ஒரு முறைதான் செய்ய முடியும்.

நீங்கள் post செய்யும்போது தானாக நடப்பவை:
- Item-ன் **purchase price history**-ல் ஒரு புதிய row சேரும், இதுவே quotation-களில் பயன்படும் **latest buying price** ஆகும்.
- இந்த vendor இந்த item-ஐ இந்த rate-ல் supply செய்கிறார் என்று காட்ட **vendor master** update ஆகும்.
- Due date உடன் (invoice date மற்றும் payment terms) ஒரு **vendor payable** உருவாகும்.
- Project-ன் cost கூடும் (நீங்கள் project-ஐ தேர்ந்தெடுத்திருந்தால்).
- Rate 5 % அல்லது அதற்கு மேல் ஏறியிருந்தால், மீண்டும் சரிபார்க்க ஒரு warning வரும்.

### பெரிய quotation-க்கு முன் விலைகளை சரிபார்ப்பது
**Item & price master**-ஐ திறந்து, பிறகு item-ஐ திறந்து, அதன் **purchase history**-ஐ பாருங்கள்: சமீபத்திய மாதங்கள் மற்றும் வருடங்களுக்கான date, vendor மற்றும் rate. Item-ல் உள்ள vendor list, எல்லா 3 அல்லது 4 supplier-களையும் அவர்களின் கடைசி rate-களுடன் காட்டும், குறைந்த விலை உள்ளது highlight செய்யப்பட்டிருக்கும்.

### பழைய விலைகளை புதுப்பிப்பது
Pipe விலைகள் தினமும் மாறும். ஒவ்வொரு காலையும் **Alerts**-ஐ திறந்து Stale Price alert-களை பாருங்கள். விரைவில் quote செய்யப்பட உள்ள flag செய்யப்பட்ட item-கள் பற்றி supplier-களுக்கு phone செய்யுங்கள், பிறகு இதில் ஒன்றை செய்யுங்கள்:
- வாங்கும்போது உண்மையான invoice-ஐ enter செய்யுங்கள், அல்லது
- Salesperson line-ஐ மாற்றுவதற்காக உறுதி செய்யப்பட்ட rate-ஐ அவரிடம் கொடுங்கள். *(Invoice இல்லாத "supplier rate confirmation" entry என்பது முன்மொழியப்பட்ட ஒரு feature, owner-உடன் இன்னும் உறுதி செய்ய வேண்டும்.)*

## 2. Automation agent-கள் உங்களுக்கு நினைவூட்டுவது

| Agent | நினைவூட்டல் |
|---|---|
| Stale Price | Latest rate 7 நாட்களுக்கு மேல் பழையதான item-கள் (pipe, cable மற்றும் வேகமாக விற்கும் மற்ற item-கள்) அல்லது 90 நாட்களுக்கு மேல் பழையதானவை (open quote அல்லது BOQ template-களில் உள்ள மற்ற item-கள்), மற்றும் ஒருமுறை கூட வாங்கப்படாத item-கள் (தற்போதைய list-ல் உள்ள பல fire-alarm மற்றும் extinguisher item-கள்) |
| Data Hygiene | 3 நாட்களுக்கு மேல் draft-ல் விடப்பட்ட purchase invoice-கள் |
| Low Stock | Reorder level உள்ள item-களில் available stock அதற்கு கீழே குறைந்தவை (distributorship stock தொடங்கியவுடன் பயனுள்ளது) |

## 3. System சரியாக வேலை செய்ய நீங்கள் enter செய்ய வேண்டியவை

| Entry | எப்போது | Skip செய்தால் |
|---|---|---|
| **ஒவ்வொரு supplier invoice-ம்**, line by line, சரியான item, size மற்றும் make உடன், post செய்யப்பட்டு | அது வந்த அன்றே | Quotation-கள் பழைய விலைகளை எடுக்கும், vendor rate-கள் தவறாக இருக்கும், payable-கள் காணாமல் போகும் |
| Invoice-ல் project (site-க்கானது என்றால்) | அதே நேரத்தில் | Project-ன் cost மற்றும் margin உண்மையை விட நன்றாக தெரியும் |
| Vendor payment terms | Vendor-ஐ create செய்யும்போது | Payables agent accounts-ஐ எச்சரிக்க முடியாது |
| Size, make மற்றும் UOM உடன் புதிய item-கள் | முதல் முறை வாங்கும்போது | Duplicate item-களும் தவறான விலைகளும் |

Tip: *Pipe GI 50 NB* ஏற்கனவே இருந்தால் "Pipe GI 2 inch" create செய்யாதீர்கள். முதலில் NB size வைத்து search செய்யுங்கள்.

## 4. உங்களுக்கான புதிய screen-கள்

### Purchase orders
ஒரு supplier-இடம் order கொடுக்க **Purchase orders**-க்கு (**Buy**-ன் கீழ்) செல்லுங்கள். வேகமான வழி: pending line-கள் உள்ள customer order-ஐ திறந்து **Create vendor PO**-ஐ கிளிக் செய்யுங்கள். Line-கள் உங்களுக்காக நிரப்பப்படும், customer order line ordered என்று mark ஆகும். ஒவ்வொரு PO-வையும் standard A4 layout-ல் print செய்து supplier-க்கு அனுப்பலாம்.
பொருட்களும் bill-ம் வந்தவுடன், PO-வை திறந்து **Create purchase invoice**-ஐ கிளிக் செய்யுங்கள். இன்னும் receive செய்ய வேண்டிய quantity-கள் நிரப்பப்பட்டிருக்கும். Bill-ஐ post செய்தவுடன், எவ்வளவு receive ஆனது என்று PO காட்டும்.

### Return to vendor
பொருட்களை supplier-க்கு திருப்பி அனுப்ப வேண்டுமென்றால், post செய்யப்பட்ட purchase invoice-ஐ திறந்து **Return to vendor**-ஐ கிளிக் செய்யுங்கள். Line-களையும் quantity-களையும் தேர்ந்தெடுங்கள். Post செய்தவுடன் அது debit note ஆகும், stock குறையும், accounts அதை vendor-ன் open bill-களுக்கு எதிராக adjust செய்யலாம்.

### Quotation line-களில் price date
ஒவ்வொரு quotation line-லும் விலையின் date மற்றும் vendor-ஐ sales இப்போது பார்க்க முடியும். Purchase invoice-களை நேரத்தில் enter செய்தால் இந்த date-கள் புதிதாக இருக்கும்.

### Vendor net due
Vendors list **Bills due** மற்றும் **Net due**-ஐ காட்டும் (adjust செய்யப்படாத debit note-களுக்கு பிறகு).

## 5. Version 4-ல் புதியவை

### What to buy
ஒவ்வொரு காலையும் **What to buy**-ஐ (**Buy**-ன் கீழ்) திறங்கள். எந்த item-கள் குறையும், எவ்வளவு வாங்க வேண்டும், யாரிடம் வாங்க வேண்டும் என்பதை உங்கள் சொந்த purchase history-லிருந்து அது காட்டும். இவை suggestion-கள் மட்டுமே. நீங்கள் முடிவு செய்து PO raise செய்யுங்கள்.
1. **Short now**: open customer order-களுக்கு, stock-ல் உள்ளதும் order-ல் உள்ளதும் சேர்ந்ததை விட அதிகம் தேவை. இவற்றை முதலில் வாங்குங்கள்.
2. **Coming up**: open quote-கள் win ஆனால் தேவைப்படும் கூடுதல் stock.
3. **Next 3 months**: கடந்த 6 மாதங்களில் வெளியே போனதை வைத்து, கவனிக்க வேண்டிய stock.
4. ஒவ்வொரு item-க்கும், **Suggested vendor** விலை, நேரத்தில் delivery மற்றும் உங்கள் கடந்த கால வாங்குதல் அடிப்படையில் rank செய்யப்படும். ஒப்பிட்டு பார்க்க **Other vendors**-ஐ கிளிக் செய்யுங்கள்.
5. **Raise PO with …**-ஐ கிளிக் செய்யுங்கள். Vendor மற்றும் quantity நிரப்பப்பட்ட ஒரு புதிய PO திறக்கும். Rate-ஐ சரிபார்த்து Save செய்யுங்கள்.

ஒரு item-ன் **Vendor comparison** மற்றும் **Buying price, last 12 months**-ஐ பார்க்க அதை கிளிக் செய்யுங்கள்.

### Purchase order-ல் vendor documents
Vendor-ன் quote, sign செய்யப்பட்ட PO, delivery challan மற்றும் test certificate-களை PO-உடன் வைத்திருங்கள்.
1. PO-வை திறங்கள். **Vendor documents** card-ஐ கண்டுபிடியுங்கள்.
2. **Add vendor documents**-ஐ கிளிக் செய்து file-களை தேர்ந்தெடுங்கள் (PDF அல்லது photo, ஒரு PO-க்கு 15 வரை).
3. File-ஐ திறக்க அதன் பெயரை கிளிக் செய்யுங்கள்.
4. தவறான file-ஐ delete செய்ய, **Remove**-ஐ கிளிக் செய்து, பிறகு **Yes, remove**-ஐ கிளிக் செய்யுங்கள். PO received, closed அல்லது cancelled ஆன பிறகு, admin மட்டுமே file-களை remove செய்ய முடியும்.

## விரைவு உதவி

**என் password-ஐ எப்படி மாற்றுவது?**
**My account**-ஐ திறக்க menu-வின் கீழே உள்ள உங்கள் பெயரை கிளிக் செய்யுங்கள், உங்கள் தற்போதைய password-ஐயும் புதிய password-ஐ இரண்டு முறையும் enter செய்து, பிறகு **Change password**-ஐ கிளிக் செய்யுங்கள். எழுத்துகளும் எண்களும் கலந்து குறைந்தது 8 characters பயன்படுத்துங்கள். உங்கள் account-ல் sign in ஆகியிருக்கும் மற்ற எந்த device-ம் sign out ஆகிவிடும்.

**Invoice-ஐ Save செய்தேன், ஆனால் விலை மாறவில்லை. ஏன்?**
அது இன்னும் draft-ஆக இருக்கலாம். **Purchase invoices**-ல் அதை திறந்து **Post**-ஐ கிளிக் செய்யுங்கள். Post செய்த பிறகுதான் விலைகள், stock மற்றும் payable-கள் update ஆகும்.

**Post செய்த invoice-ல் தவறான rate enter செய்துவிட்டேன். Edit செய்யலாமா?**
Price history-ஐ பாதுகாக்க, post செய்யப்பட்ட invoice lock ஆகிவிடும். உங்கள் admin-இடம் சொல்லுங்கள், அவர் அதை சரிசெய்ய உதவுவார்.

**ஒரே item வெவ்வேறு பெயர்களில் இரண்டு முறை வருகிறது. என்ன செய்வது?**
சரியான NB size மற்றும் make உள்ளதை பயன்படுத்துங்கள், duplicate பற்றி உங்கள் admin-இடம் சொல்லுங்கள், அவர் அதை சரி செய்வார்.

**சிறிய local purchase-களையும் enter செய்ய வேண்டுமா?**
அவை ஒரு site-க்காக வாங்கப்பட்டால், site engineer பொதுவாக அவற்றை **Expenses**-ன் கீழ் expense-ஆக பதிவு செய்வார். Material-க்கான supplier invoice-கள் எப்போதும் **Purchase invoices**-ல்தான் போகும்.

**ஒரு vendor-க்கு நாம் எவ்வளவு தர வேண்டும் என்று எங்கே பார்ப்பது?**
**Vendors**-ஐ திறந்து vendor-ஐ தேர்ந்தெடுங்கள். அவர்களின் bill-கள், payment-கள் மற்றும் outstanding balance-ஐ பார்க்கலாம்.

---

Sirah Digital தயாரித்தது · https://sirahdigital.in/
