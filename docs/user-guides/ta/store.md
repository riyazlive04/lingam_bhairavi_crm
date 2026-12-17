# User Guide: Store / Dispatch

இந்த guide, customer-களுக்கும் site-களுக்கும் material dispatch செய்யும், பின்னர் stock-ஐ நிர்வகிக்கப் போகும் staff-க்கானது (system role **store**).

இது தீர்க்கும் பிரச்சனை: ஒரு customer PO-ல் 10 line-கள் இருந்தால், 9 deliver ஆகும், ஒன்று stock இல்லாமல் அல்லது transit-ல் இருக்கும். அந்த கடைசி line **மற்ற order-களின் அழுத்தத்தில் மறந்து போய்விடும்** (kickoff meeting [15:50 to 16:15]). இப்போது system, deliver ஆகாத ஒவ்வொரு line-ஐயும் deliver ஆகும் வரை உங்கள் கண் முன் வைத்திருக்கும்.

## உங்கள் முதல் நாள்

1. https://lingam.sirahagents.com என்ற link-ஐ திறந்து, உங்கள் admin கொடுத்த email மற்றும் password-ஐ வைத்து login செய்யுங்கள். முதல் முறை, வேறு எதையும் செய்வதற்கு முன் உங்கள் சொந்த password-ஐ set செய்யுமாறு CRM கேட்கும்.
2. Pop-up-ஐ படியுங்கள். இன்னும் deliver ஆகாத ஒவ்வொரு PO line-ஐயும் அது list செய்யும்.
3. **Orders & delivery**-ஐ திறந்து pending line-களை பாருங்கள். ஒரு order-ன் line-களையும் அவற்றின் status-ஐயும் பார்க்க அதை கிளிக் செய்யுங்கள்.
4. கீழே உள்ள பகுதி 1-ஐ பின்பற்றி, உங்கள் அடுத்த உண்மையான dispatch-ஐ system-ல் பதிவு செய்யுங்கள்.
5. நீங்கள் stock-ஐ கையாள்வீர்கள் என்றால், கையில் உள்ளது, reserve செய்யப்பட்டது மற்றும் available உள்ளதை பார்க்க **Stock**-ஐ திறங்கள்.

### வழி கண்டுபிடிப்பது எப்படி
- Phone-ல், கீழே உள்ள tab bar உங்களுக்கு **Home**, **Orders & delivery**, **Stock** மற்றும் **Returns**-ஐ தரும். முழு menu-க்கு **More**-ஐ tap செய்யுங்கள்.
- Menu-வில், உங்கள் வேலை **Deliver** (**Orders & delivery** மற்றும் **Returns**) மற்றும் **Buy** (**Purchase orders**, **Purchase invoices**, **Item & price master** மற்றும் **Stock**) ஆகியவற்றில் உள்ளது.
- மேல் bar-ல் உள்ள **New** button ஒரே click-ல் **New expense**-ஐ தொடங்கும்.

## 1. தினசரி வேலை

### Login செய்யும்போது
ஒரு **pop-up deliver ஆகாத எல்லா PO line-களையும் list செய்யும்**: customer, PO number, item (உதாரணமாக *Pipe MS 65 NB* அல்லது *2 way FBI valve*), pending quantity, expected date மற்றும் எத்தனை நாள் overdue. Overdue line-கள் மேலே இருக்கும். Order-ஐ திறக்க ஒரு line-ஐ கிளிக் செய்யுங்கள், அல்லது இப்போதைக்கு pop-up-ஐ close செய்யுங்கள். Line deliver ஆகும் வரை, உங்கள் அடுத்த login-ல் அது மீண்டும் வரும்.

### Material dispatch செய்வது
1. **Orders & delivery**-ஐ திறந்து, customer order-ஐ தேர்ந்தெடுத்து **Record delivery**-ஐ கிளிக் செய்யுங்கள்.
2. எல்லா pending line-களும் list ஆகும், pending quantity ஏற்கனவே நிரப்பப்பட்டிருக்கும்.
3. ஒவ்வொரு line-லும் உண்மையில் அனுப்பிய quantity-ஐ மாற்றுங்கள். அது pending-ஐ விட குறைவாக இருக்கலாம் (partial delivery).
4. Challan date மற்றும் vehicle number-ஐ enter செய்யுங்கள். DC number (`LBE/DC/2026-27/0001` போல) நீங்கள் Save செய்யும்போது தானாக கொடுக்கப்படும்.
5. **Save** செய்யுங்கள், தேவைப்பட்டால் delivery challan-ஐ print செய்யுங்கள்.

Line status தானாகவே update ஆகும்: **Pending**, பிறகு **Partial**, பிறகு **Delivered**.

### Item இன்னும் கிடைக்கவில்லை அல்லது பின்னர் வரும்
Order line-ல், status-ஐ **In transit** என்று set செய்து **expected date**-ஐ enter செய்யுங்கள், பயனுள்ளதாக இருந்தால் ஒரு note-ம் சேருங்கள் (உதாரணமாக, "Supplier dispatch on Monday"). அந்த date-ல் system உங்களுக்கு நினைவூட்டும்.

### எல்லாம் deliver ஆனவுடன்
Order accounts-க்காக **Ready to invoice**-க்கு நகரும். நீங்கள் யாரிடமும் சொல்ல தேவையில்லை.

### Stock (distributorship தொடங்கியவுடன்)
Company stock வைத்திருக்கத் தொடங்கும்போது (உதாரணமாக, fire-alarm panel-கள்), receive செய்த பொருட்களையும் project-களுக்கு issue செய்தவற்றையும் பதிவு செய்யவும், **allocations**-ஐ பார்க்கவும் **Stock**-ஐ பயன்படுத்துவீர்கள்: 100 panel-களில் எத்தனை எந்த order-க்கு reserve செய்யப்பட்டுள்ளன. Phase 2-ல் இது உங்கள் தினசரி வேலையின் ஒரு பகுதியாகும்.

## 2. Automation agent-கள் உங்களுக்கு நினைவூட்டுவது

| Agent | நினைவூட்டல் |
|---|---|
| Pending Delivery | Deliver ஆகாத ஒவ்வொரு line-க்கும் ஒரு alert: expected date கடந்தவுடன் critical, ஒரு order-க்கு 3 நாட்களுக்கு மேல் delivery date இல்லையென்றால் warning, அடுத்த 3 நாட்களில் due ஆகும் line-களுக்கு முன்னறிவிப்பு. நீங்கள் delivery-ஐ பதிவு செய்தவுடன் alert தானாகவே clear ஆகும் |

Low stock alert-கள் (reorder level-க்கு கீழே உள்ள item-கள்) purchase team-க்கு போகும், எனவே நீங்கள் முதலில் பற்றாக்குறையை கவனித்தால் அவர்களிடம் சொல்லுங்கள்.

## 3. System சரியாக வேலை செய்ய நீங்கள் enter செய்ய வேண்டியவை

| Entry | எப்போது | Skip செய்தால் |
|---|---|---|
| **ஒவ்வொரு delivery-ம்**, ஒவ்வொரு line-லும் உண்மையான quantity உடன் | Vehicle கிளம்பும்போது | ஏற்கனவே deliver ஆன item-களை pop-up காட்டிக்கொண்டே இருக்கும், அல்லது அதைவிட மோசமாக, ஏதாவது pending இருக்கும்போது எதுவும் pending இல்லை என்று காட்டும் |
| இன்னும் கிடைக்காத item-களுக்கு In-transit status மற்றும் expected date | தெரிந்தவுடனே | நினைவூட்டல் இருக்காது, item மறந்து போகும் |
| சரியான partial quantity-கள் | Dispatch செய்யும்போது | Invoice quantity-கள் தவறாக இருக்கும் |

விதி: **delivery entry இல்லாமல் store-லிருந்து எதுவும் வெளியே போகக்கூடாது.**

## 4. உங்களுக்கான புதிய screen-கள்

### Customer returns
Customer-இடமிருந்து material திரும்பி வந்தால், order-ஐ திறந்து **Record return**-ஐ கிளிக் செய்யுங்கள். பொருட்களை மீண்டும் shelf-ல் வைக்க முடியும் என்றால் **restock**-ஐ tick செய்யுங்கள். Restock செய்த பொருட்கள் stock-ல் **Customer return** என்று காட்டும்.

### Return to vendor
Supplier-க்கு திருப்பி அனுப்பிய பொருட்கள் purchase invoice-லிருந்து **Return to vendor** மூலம் பதிவு செய்யப்படும். அவை stock-ல் **Returned to vendor** என்று காட்டும், கையில் உள்ள stock-ஐ குறைக்கும்.

### Purchase orders
Supplier-களிடம் என்ன order செய்யப்பட்டுள்ளது, எவ்வளவு வந்துள்ளது என்று **Purchase orders** காட்டும், எனவே store-க்கு என்ன வரும் என்று உங்களுக்கு தெரியும்.

### Return-க்கு பிறகு pending delivery-கள்
Customer பொருட்களை திருப்பி கொடுத்தால், அந்த quantity order-ல் மீண்டும் pending ஆக கணக்கிடப்படும், எனவே replacement dispatch செய்யலாம்.

## விரைவு உதவி

**என் password-ஐ எப்படி மாற்றுவது?**
**My account**-ஐ திறக்க menu-வின் கீழே உள்ள உங்கள் பெயரை கிளிக் செய்யுங்கள், உங்கள் தற்போதைய password-ஐயும் புதிய password-ஐ இரண்டு முறையும் enter செய்து, பிறகு **Change password**-ஐ கிளிக் செய்யுங்கள். எழுத்துகளும் எண்களும் கலந்து குறைந்தது 8 characters பயன்படுத்துங்கள். உங்கள் account-ல் sign in ஆகியிருக்கும் மற்ற எந்த device-ம் sign out ஆகிவிடும்.

**நான் ஒன்றை deliver செய்தேன், ஆனால் அது இன்னும் pending என்று காட்டுகிறது. ஏன்?**
Delivery பதிவு செய்யப்படாமல் இருக்கலாம், அல்லது enter செய்த quantity அனுப்பியதை விட குறைவாக இருக்கலாம். **Orders & delivery**-ல் order-ஐ திறந்து delivery entry-களை சரிபாருங்கள்.

**இப்போது பாதி quantity-ஐ deliver செய்து மீதியை பின்னர் செய்யலாமா?**
ஆம். நீங்கள் அனுப்பியதை மட்டும் enter செய்யுங்கள். Line Partial என்று காட்டும், மீதி உங்கள் pending list-ல் இருக்கும்.

**Pop-up நீளமாக இருக்கிறது. அதை மறைக்கலாமா?**
இப்போதைக்கு close செய்யலாம், ஆனால் line-கள் deliver ஆகும் வரை உங்கள் அடுத்த login-ல் அது மீண்டும் வரும். அதை சுருக்க சிறந்த வழி, delivery-களை பதிவு செய்வதும் expected date-களை set செய்வதும்தான்.

**DC number என்றால் என்ன, அதை நான் டைப் செய்ய வேண்டுமா?**
அது delivery challan number. System அதை வரிசைப்படி உங்களுக்காக நிரப்பும், எனவே நீங்கள் டைப் செய்ய தேவையில்லை.

---

Sirah Digital தயாரித்தது · https://sirahdigital.in/
