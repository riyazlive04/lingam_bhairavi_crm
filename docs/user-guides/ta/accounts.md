# User Guide: Accounts

இந்த guide accounts staff-க்கானது (system role **accounts**). Statutory accounts மற்றும் GST returns-க்கு நீங்கள் தொடர்ந்து **Tally / Vyapar** பயன்படுத்துவீர்கள். CRM-ல் delivered orders-க்கு customer invoices போடுவீர்கள், payments மற்றும் advances-ஐ பதிவு செய்வீர்கள், credit note மற்றும் debit note-களை கையாள்வீர்கள், expenses-ஐ approve செய்வீர்கள், **customer and vendor outstanding**-ஐ கவனித்துக்கொள்வீர்கள். உங்களுக்காக system **payment reminder emails**-ஐயும் அனுப்பும்.

> **CRM தன் entries-ஐ உங்களுக்காக Tally-க்கு அனுப்பும்.** Invoices, bills, payments மற்றும் returns-ஐ CRM-ல் போடுங்கள். **Tally sync** தினமும் காலையில் அவற்றை Tally-ல் post செய்யும். அவற்றை மீண்டும் Tally-ல் டைப் செய்ய வேண்டாம். Section 5-ஐ பாருங்கள்.

## உங்கள் முதல் நாள்

1. https://lingam.sirahagents.com என்ற link-ஐ திறந்து, உங்கள் admin கொடுத்த email மற்றும் password கொண்டு login செய்யுங்கள். முதல் முறை, வேறு எதற்கும் முன் உங்கள் சொந்த password-ஐ set செய்யச் சொல்லி CRM கேட்கும்.
2. **Billing & outstanding**-ஐ திறந்து ageing view-ஐ பாருங்கள். இதுதான் உங்கள் முக்கிய screen.
3. **Customers**-ஐ திறந்து, ஒவ்வொரு regular customer-க்கும் email address, GSTIN மற்றும் credit days இருக்கிறதா என்று சரிபாருங்கள். Reminders இவற்றை நம்பித்தான் வேலை செய்யும்.
4. **Expenses**-ஐ திறந்து approval-க்காக காத்திருக்கும் vouchers-ஐ பாருங்கள்.
5. System தயார் செய்த அல்லது அனுப்பிய reminder emails-ஐ பார்க்க **Email outbox**-ஐ திறங்கள்.

### வழி கண்டுபிடிப்பது
- உங்கள் வேலை பெரும்பாலும் menu-வின் **Money** group-ல் இருக்கும்: **Billing & outstanding**, **Advances**, **Reports & profit** மற்றும் **Email outbox**. **Customers**, **Orders & delivery**, **Returns**, **Purchase orders**, **Purchase invoices**, **Vendors**, **Projects**, **Expenses** மற்றும் **AMC**-ஐயும் பயன்படுத்துவீர்கள்.
- மேலே உள்ள bar-ல் இருக்கும் **New** பட்டன் ஒரே click-ல் **Record payment**, **Record advance** அல்லது **New expense**-ஐ தொடங்கும்.
- Phone-ல், கீழே உள்ள tab bar **Home**, **Billing & outstanding**, **Expenses** மற்றும் **Reports & profit**-ஐ தரும். மற்ற எல்லாவற்றுக்கும் **More**-ஐ tap செய்யுங்கள்.

## 1. தினசரி வேலை

### காலை (15 நிமிடம்)
1. Pop-up-ஐ படியுங்கள்: overdue receivables மற்றும் உங்கள் approval-க்காக காத்திருக்கும் expenses.
2. **Home**-ல், **Receivables** (overdue amount உடன்), **Payables due in 7 days** மற்றும் **Profit this month**-ஐ சரிபாருங்கள். Deliver ஆகியும் இன்னும் invoice போடாத orders-ஐ **Needs your attention** காட்டும்.
3. Approval-க்காக காத்திருக்கும் expenses-ஐ முடித்துவிடுங்கள்.

### Sales invoice போடுவது
1. **Orders & delivery**-ஐ திறந்து, delivered order-ஐ தேர்ந்தெடுத்து **Create invoice**-ஐ கிளிக் செய்யுங்கள். Manual invoice-க்கு, **Billing & outstanding**-ஐ திறந்து **New invoice**-ஐ தேர்ந்தெடுங்கள் (**Bill type**-ன் கீழ் **With GST** அல்லது **Without GST**-ஐ தேர்ந்தெடுங்கள்).
2. Lines மற்றும் quantities, deliver ஆனதிலிருந்து வரும். Supply மற்றும் erection amounts தனித்தனியாக வைக்கப்படும்.
3. GST உங்களுக்காக தானாக போடப்படும்: Tamil Nadu customers-க்கு **CGST 9 % + SGST 9 %**, மற்ற மாநிலங்களுக்கு **IGST 18 %**. Default 18 %, ஆனால் item-க்கு item rate மாறலாம்.
4. Customer-ன் GSTIN, billing address மற்றும் PO reference-ஐ சரிபாருங்கள்.
5. Save செய்யுங்கள். `LBE/INV/2026-27/0001` போன்ற ஒரு number கிடைக்கும். பிறகு அதை print (A4) செய்யுங்கள் அல்லது PDF ஆக save செய்து அனுப்புங்கள்.

### GST இல்லாத bills (bill of supply)
சில sales-க்கு GST இருக்காது (exempt அல்லது non-GST supplies). இவற்றுக்கு tax invoice-க்கு பதிலாக **bill of supply** கொடுங்கள்.
1. **Billing & outstanding → Invoices**-ல், **New invoice**-ஐ கிளிக் செய்யுங்கள். **Bill type**-ன் கீழ் **Without GST**-ஐ தேர்ந்தெடுங்கள்.
2. GST column மறைந்துவிடும், ஒவ்வொரு line-ம் 0 %-ல் charge ஆகும். இந்த bill-க்கு `LBE/BOS/2026-27/0001` போல தனி number series கிடைக்கும்.
3. Print-ல் **Bill of supply** என்றும், "No GST is charged on this bill" என்ற line-ம் வரும்.
4. Payments, receivables, statements மற்றும் reminders எல்லாம் tax invoice-க்கு போலவே வேலை செய்யும்.

**Invoices** மற்றும் **Payments** tabs-ல் **With GST** மற்றும் **Without GST** filters உள்ளன, Excel download-ல் ஒரு GST column இருக்கும்.

### GST reports
**Billing & outstanding → GST reports**-ஐ திறங்கள். இது இந்த financial year-ல் திறக்கும். ஒரு period அல்லது From மற்றும் To date-ஐ தேர்ந்தெடுங்கள், GST உடன் அல்லது GST இல்லாமல் என்பதையும் தேர்ந்தெடுங்கள். நான்கு views உள்ளன:
- **Sales register:** அந்த period-ல் உள்ள ஒவ்வொரு bill-ம், taxable value, GST மற்றும் total உடன், GST உடன் மற்றும் GST இல்லாமல் என்று பிரித்து.
- **Receivables:** ஒவ்வொரு பக்கமும் இன்னும் open-ஆக இருப்பது, ageing உடன்.
- **Payments received:** GST bills, GST இல்லாத bills மற்றும் advances-க்கு எதிராக வந்த பணம், payment mode வாரியாகவும்.
- **Monthly summary:** மாதம் வாரியாக, bill செய்தது மற்றும் வந்தது, GST உடன் மற்றும் GST இல்லாமல்.

**Download Excel** நான்கையும் ஒரே file-ல் sheets ஆக தரும். இந்த reports-ல் credit notes கழிக்கப்படுவதில்லை.

### Customer payment-ஐ பதிவு செய்வது
Invoice-ஐ திறந்து **Record payment**-ஐ கிளிக் செய்யுங்கள். Amount, date, mode (bank transfer, UPI, cheque அல்லது cash) மற்றும் reference number-ஐ டைப் செய்யுங்கள். Outstanding உடனே update ஆகும், நீங்கள் ஒரு receipt print செய்யலாம். Invoice போடுவதற்கு முன் வந்த பணம் **Advances**-ன் கீழ் போகும் (section 4-ஐ பாருங்கள்).

### Vendor payments
**Purchase invoices**-ல் bill-ஐ திறந்து **Record payment**-ஐ கிளிக் செய்யுங்கள், அல்லது **Billing & outstanding**-ன் payments tab-ல் உள்ள **Record vendor payment**-ஐ பயன்படுத்துங்கள். Payables list update ஆகும்.

### Expenses-ஐ approve செய்வது
**Expenses**-ல், submit செய்யப்பட்ட vouchers-ஐ திறங்கள். Amount, category, project, bill அல்லது receipt number மற்றும் ஏதேனும் split இருந்தால் அதை சரிபாருங்கள், amount-உடன் ஒப்பிட **Bill photos**-ஐ திறந்து பாருங்கள். **Approve**-ஐ கிளிக் செய்யுங்கள் (இது அதை project cost-ல் சேர்க்கும்) அல்லது காரணத்துடன் **Reject** செய்யுங்கள்.

### Outstanding reports
- **Customer outstanding:** customer வாரியாக, 0 to 30, 31 to 60, 61 to 90 மற்றும் 90 நாட்களுக்கு மேல் என்ற ageing உடன். நீங்கள் customer statement (ledger)-ஐ print செய்யலாம் அல்லது Excel-க்கு export செய்யலாம்.
- **Vendor outstanding:** vendor வாரியாக, due dates உடன்.

## 2. Automation agents என்ன செய்யும், உங்களுக்கு என்ன நினைவூட்டும்

| Agent | இது என்ன செய்யும் |
|---|---|
| Receivables & Dunning | கம்பெனியின் Office 365 mailbox-லிருந்து **customers-க்கு emails அனுப்பும்**. ஒவ்வொரு customer-க்கும் அவர்களின் overdue invoices-க்கு ஒரே combined statement போகும்: ஒரு invoice 1 நாள் overdue ஆனதும் முதல் email, பிறகு ஒவ்வொரு 7 நாளுக்கும், அதிகபட்சம் 3 reminders. ஒவ்வொரு email-லும் invoice number, date, amount, வந்த amount மற்றும் balance இருக்கும். Email address உள்ள மற்றும் reminders on-ஆக உள்ள customers-க்கு மட்டுமே email போகும். Reminders முடிந்ததும், அல்லது ஒரு invoice 60 நாட்களுக்கு மேல் overdue ஆனால், அந்த customer-ஐ **call** செய்யும்படி உங்களுக்கு alert வரும். |
| Payables | 7 நாட்களுக்குள் due ஆகும் vendor bills, ஏற்கனவே overdue ஆனவை |
| Data Hygiene | 2 நாட்களுக்குப் பிறகும் முழுமையாக invoice போடாத delivered orders, approval-க்காக 3 நாட்களுக்கு மேல் காத்திருக்கும் expense vouchers, unpaid invoices இருந்தும் email address இல்லாத customers |

ஒரு customer-க்கு reminders-ஐ நிறுத்த (உதாரணமாக, dispute அல்லது special arrangement நடக்கும்போது), **Customers**-ல் அந்த customer-ஐ திறந்து **Auto reminders**-ஐ off செய்யுங்கள்.

## 3. System சரியாக வேலை செய்ய நீங்கள் போட வேண்டியவை

| Entry | எப்போது | போடாவிட்டால் |
|---|---|---|
| ஒவ்வொரு delivered order-க்கும் ஒரு sales invoice | Delivery ஆன 2 நாட்களுக்குள் | Revenue மற்றும் outstanding தவறாக இருக்கும், reminders தொடங்க முடியாது |
| **ஒவ்வொரு customer payment-ம்**, அதன் invoice-ல் பதிவு செய்து | பணம் வந்த அதே நாள் | ஏற்கனவே கட்டிய amount-க்கு customers-க்கு reminder emails போகும், இது சங்கடமாக இருக்கும் |
| Vendor payments | பணம் கொடுத்தவுடன் | Payables alerts வந்துகொண்டே இருக்கும் |
| Customer credit days மற்றும் email | Customer உருவாக்கும்போது அல்லது முதல் invoice போடும்போது | Due dates மற்றும் reminders தவறாக இருக்கும் |
| Expense approvals | 2 நாட்களுக்குள் | Project costs முழுமையாக இருக்காது, engineers-க்கு system மேல் நம்பிக்கை போய்விடும் |

மிக முக்கியமான விதி: **payments-ஐ அதே நாளில் பதிவு செய்யுங்கள்**, ஏனென்றால் reminder emails தினமும் காலையில் தானாகவே போகும்.

## 4. உங்களுக்கான புதிய screens

### Advances
Invoice போடுவதற்கு முன் customer பணம் கட்டினால், **Advances**-ஐ திறந்து (**Money**-ன் கீழ், அல்லது **New** menu-வில் அல்லது order-ல் உள்ள **Record advance**) அதை பதிவு செய்யுங்கள். பிறகு, invoice page-ல் உள்ள **Apply advance**-ஐ பயன்படுத்தி அதை அந்த invoice-க்கு எதிராக set செய்யுங்கள். Invoice balance அல்லது பயன்படுத்தாத advance-ஐ விட அதிகமாக எப்போதும் apply செய்ய முடியாது.

### Credit notes மற்றும் debit notes
**Returns** (**Deliver**-ன் கீழ்) customers-இடமிருந்து திரும்ப வரும் goods (credit notes) மற்றும் vendors-க்கு திரும்ப போகும் goods (debit notes)-ஐ காட்டும். ஒரு credit note post ஆன பிறகு, open invoice-ஐ குறைக்க **Adjust against invoice**-ஐ பயன்படுத்துங்கள். Debit notes-ஐயும் இதே போல open vendor bills-க்கு எதிராக adjust செய்யலாம்.

### Net due
Receivables, Customers list மற்றும் ஒவ்வொரு customer page-ம் **Invoices due** மற்றும் **Net due**-ஐ காட்டும் (invoices due-லிருந்து adjust செய்யாத credit notes மற்றும் பயன்படுத்தாத advances-ஐ கழித்தது). Vendors-க்கு, **Net due** என்பது bills due-லிருந்து adjust செய்யாத debit notes-ஐ கழித்தது.

### Reports & profit
**Reports & profit** மாத profit-ஐ தரும்: credit notes-க்குப் பிறகு sales, cost of goods, expenses, gross மற்றும் net profit, கூடவே order, project, customer மற்றும் item வாரியான profit. இதை Excel-க்கு export செய்யலாம்.

### AMC billing
**AMC** (**Service**-ன் கீழ்) ஒவ்வொரு contract-ன் value மற்றும் billing frequency-ஐ காட்டும். Invoice போட contract-ல் (அல்லது chargeable service call-ல்) உள்ள **Create invoice**-ஐ பயன்படுத்துங்கள்.

## 5. Tally sync

**Tally sync**-ஐ திறங்கள் (**Money**-ன் கீழ்). Admin மற்றும் accounts மட்டுமே இதை பார்க்க முடியும்.

### Tally-க்கு எது போகும், எது போகாது

| Tally-க்கு போகும் | Tally-க்கு **போகாது** (இவற்றை நீங்களே Tally-ல் போடுங்கள்) |
|---|---|
| Customers (Sundry Debtors ஆக) மற்றும் vendors (Sundry Creditors ஆக) | Expense vouchers |
| Sales invoices மற்றும் bills of supply (GST lines இல்லாமல்; நீங்கள் set செய்திருந்தால் **Sales without GST** ledger-க்கு post ஆகும்) | Stock movements: site-க்கு issue செய்த material, deliveries, stock returns |
| Post செய்த purchase bills | ஏற்கனவே அனுப்பிய document-ஐ cancel செய்வது. அதை Tally-லும் cancel செய்யுங்கள் |
| Customers-இடமிருந்து வந்த receipts மற்றும் advances | ஒரு advance அல்லது credit note-ஐ invoice-க்கு apply செய்வது |
| Vendors-க்கு கொடுத்த payments | |
| Credit notes (customer returns) மற்றும் debit notes (vendor-க்கு returns) | |

இது மறுபக்கமும் வேலை செய்யும்: Tally-ல் நீங்கள் போடும் receipt CRM-க்கு திரும்ப வந்து invoice-ஐ paid என்று mark செய்யும், invoice number bill reference அல்லது narration-ல் இருந்தால்.

**Settings**-ல் உள்ள **Sync documents dated on or after** date அன்று அல்லது அதற்குப் பிறகு தேதியிட்ட documents மட்டுமே அனுப்பப்படும்.

### தினமும் காலையில், தானாகவே
**Turn on Tally sync** tick செய்திருக்கும் வரை (**Settings** tab-ல்), sync தினமும் காலை 8:00 AM-க்கு ஓடும். நீங்கள் எதையும் அழுத்த வேண்டியதில்லை. அது சரியாக வேலை செய்ததா என்று பார்க்க தினமும் ஒரு முறை **Overview** tab-ஐ சரிபாருங்கள்.

### பெரிய sync-க்கு முன்: Preview sync
1. Page-ன் மேலே உள்ள **Preview sync**-ஐ கிளிக் செய்யுங்கள்.
2. **Preview: what Sync now would do** card-ஐ படியுங்கள். Tally-க்கு எதுவும் அனுப்பப்படாது, CRM-ல் எதுவும் மாறாது.
3. ஒவ்வொரு line-க்கும் ஒரு label இருக்கும்:
   - **New in Tally**: இந்த record Tally-ல் புதிதாக உருவாக்கப்படும்.
   - **Changes in Tally**: இந்த record ஏற்கனவே Tally-ல் உள்ளது, CRM-ல் edit செய்யப்பட்டது, அதனால் Tally update ஆகும்.
   - **Receipt from Tally**: Tally-ல் போட்ட ஒரு receipt, இது இந்த CRM invoice-ஐ paid என்று mark செய்யும்.
4. **records would need a look** என்று தெரிந்தால், ஒவ்வொன்றையும் திறந்து (பெயர் ஒரு link), சரிசெய்து, மீண்டும் **Preview sync**-ஐ கிளிக் செய்யுங்கள்.
5. Card-ல் **A sync has run since this preview** என்று வந்தால், மீதி என்ன இருக்கிறது என்று பார்க்க மீண்டும் **Preview sync**-ஐ கிளிக் செய்யுங்கள்.

Sync off-ஆக இருக்கும்போதும் Preview வேலை செய்யும், அதனால் live போவதற்கு முன் எல்லாவற்றையும் சரிபார்க்கலாம்.

### இப்போதே அனுப்புவது: Sync now
1. **Sync now**-ஐ கிளிக் செய்யுங்கள் (sync on-ஆக இருக்கும்போது மட்டுமே தெரியும்).
2. எதுவும் அனுப்பப்படுவதற்கு முன், CRM ஒரு backup எடுக்கும். Backup எடுக்க முடியாவிட்டால், **எதுவும் அனுப்பப்படாது**, அதை சொல்லும் ஒரு message தெரியும். பிறகு மீண்டும் முயற்சி செய்யுங்கள், அல்லது Sirah Digital-ஐ call செய்யுங்கள்.
3. முடிந்ததும், மேலே உள்ள message எத்தனை records அனுப்பப்பட்டன என்று சொல்லும்.

ஏற்கனவே அனுப்பப்பட்டு மாறாத record skip செய்யப்படும், அதனால் **Sync now**-ஐ இரண்டு முறை அழுத்தினாலும் Tally-ல் duplicates ஒருபோதும் உருவாகாது.

### Run history மற்றும் backup
- **Run history** கடைசி 20 runs-ஐ காட்டும்: எப்போது, கையால் ஓட்டியதா அல்லது daily-யா, எத்தனை அனுப்பப்பட்டன, எத்தனை மாறவில்லை, கொண்டுவந்த receipts மற்றும் errors.
- ஒவ்வொரு run-லும் **Download** link உடன் **Backup taken …** என்ற line தெரியும். அந்த file, run-க்கு முன் இருந்த Tally balances மற்றும் அந்த run உருவாக்கிய அல்லது மாற்றிய ஒவ்வொரு record-ஐயும் காட்டும். ஏதாவது தவறாக தெரிந்தால் அதை வைத்திருங்கள், Sirah Digital-க்கு அனுப்புங்கள்.
- இந்த backup உங்கள் Tally books-ன் முழு copy இல்லை. **உங்கள் வழக்கமான Tally backup-ஐ** இன்று செய்வது போலவே Tally-க்குள் **தொடர்ந்து எடுங்கள்**.

### Fail ஆன records-ஐ சரிசெய்வது
1. **Run history**-ல், அந்த run-ல் உள்ள **Show … records that need a look**-ஐ திறங்கள்.
2. **Error** என்றால் அந்த record அனுப்பப்படவில்லை. **Note** தகவலுக்காக மட்டுமே.
3. Record பெயரை கிளிக் செய்யுங்கள். அது CRM-ல் திறக்கும்.
4. Record-ன் கீழ் உள்ள message-ஐ படித்து, அது சொல்வதை சரிசெய்யுங்கள். Message ஒரு ledger பற்றியது என்றால், **Settings**-ல் உள்ள ledger பெயர் Tally-ல் உள்ளது போலவே சரியாக match ஆகிறதா என்று சரிபாருங்கள். Message புரியவில்லை என்றால், ஒரு screenshot-ஐ Sirah Digital-க்கு அனுப்புங்கள்.
5. சரிபார்க்க **Preview sync**-ஐ கிளிக் செய்யுங்கள், பிறகு **Sync now**, அல்லது நாளைய run-க்காக காத்திருங்கள். சரிசெய்த record மட்டுமே அனுப்பப்படும்.

### Balances-ஐ சரிபார்ப்பது: Reconciliation
**Reconciliation** card ஒவ்வொரு customer-ன் CRM outstanding-ஐ அவர்களின் Tally balance-உடன் ஒப்பிடும். **Matches** என்றால் சரி. **Differs** என்றால் பொதுவாக ஒரு receipt, credit note அல்லது opening balance ஒரு system-ல் மட்டுமே உள்ளது, அல்லது ஒரு sale sync start date-க்கு முன் தேதியிடப்பட்டுள்ளது என்று அர்த்தம். விடுபட்ட entry-ஐ கண்டுபிடித்து சரியான இடத்தில் சேருங்கள்.

### Office PC-ல் Tally: LBE Tally Connector
Office-ல் ஒரு PC-ல் Tally ஓடினால், Settings-ல் **Mode: This office PC (LBE Tally Connector)**-ஐ பயன்படுத்துங்கள்.
1. **Overview**-ல், **Set up connector**-ஐ அழுத்துங்கள். அந்த file-ஐ Tally PC-க்கு copy செய்து, right-click செய்து **Run with PowerShell**-ஐ தேர்ந்தெடுங்கள்.
2. சில வினாடிகளுக்குள் **LBE Tally Connector** card-ல் **Online** என்று தெரியும்.
3. Tally PC on-ஆக இருந்து Tally திறந்திருக்கும் வரை, CRM-ல் login செய்த எந்த computer-லிருந்தும் **Sync now** வேலை செய்யும். ஓடும்போது, எத்தனை steps முடிந்தன என்று page காட்டும், தானாகவே update ஆகும்.
4. **Automatic sync** (Settings) default-ஆக காலை 7 AM முதல் இரவு 9 PM வரை ஒவ்வொரு மணி நேரமும் ஓடும்.
5. **Sync direction:** **Tally to CRM sync** (default) உங்கள் books-ல் ஒருபோதும் எழுதாது. **2-way Tally sync** CRM documents-ஐயும் Tally-க்கு அனுப்பும், duplicates இல்லாமல். **What to bring in from Tally**-ன் கீழ், நிறுத்த விரும்பும் எதையும் untick செய்யுங்கள்.

### Tally-லிருந்து என்ன வரும்
ஒவ்வொரு வகைக்கும் **Settings → What to bring in from Tally**-ல் தனி tick box உள்ளது: customers (Sundry Debtors), vendors (Sundry Creditors), stock items, sales invoices மற்றும் bills, purchase bills, receipts, vendors-க்கு payments, credit notes, debit notes மற்றும் opening balances.
- **முதல் sync:** உங்கள் books-ன் தொடக்கத்திலிருந்து எல்லாம், ஒரு தடவைக்கு சில நாட்கள். Tally பதில் சொல்ல தாமதமானால், CRM குறைவான நாட்களை கேட்டு தானாகவே தொடரும். நீண்ட history-க்கு சில syncs ஆகும். Tick boxes-ன் கீழ் உள்ள line எவ்வளவு தூரம் வந்திருக்கிறது என்று காட்டும்.
- **அதன் பிறகு:** ஒவ்வொரு sync-ம் கடைசி 45 நாட்களை மீண்டும் பார்க்கும், அதனால் தாமதமான entries மற்றும் edits-ம் வந்துவிடும்.
- **Duplicates இல்லை:** ஒவ்வொரு record-ம் அதன் Tally ID மூலம் match செய்யப்படும். அதே financial year-ல் அதே number ஏற்கனவே CRM-ல் உள்ள bill, அதனுடன் match செய்யப்படும், copy செய்யப்படாது. ஏற்கனவே CRM-ல் உள்ள customer (அதே பெயர் அல்லது GSTIN) match செய்யப்படும், அதன் காலியான details மட்டுமே நிரப்பப்படும்.
- **Receipts:** bill-wise details அல்லது narration-ல் குறிப்பிட்ட bills-ஐ settle செய்யும். Reference இல்லையென்றால், customer-ன் பழைய open bills முதலில் settle ஆகும், மீதி இருந்தால் அது Billing-ல் நீங்கள் apply செய்யக்கூடிய advance ஆக வைக்கப்படும்.
- **Opening balances:** உங்கள் books-ன் தொடக்கத்தில் ஒவ்வொரு party-யும் கட்ட வேண்டியிருந்தது, முந்தைய நாள் தேதியிட்ட ஒரு opening bill (அல்லது advance) ஆக வரும்.
- **Edits மற்றும் cancellations** பின்னர் Tally-ல் செய்யப்பட்டால், sales மற்றும் purchase bills-க்கு copy செய்யப்படும்.
- **Read all of Tally again** முழு history-ஐயும் இன்னொரு முறை பார்க்கும். எதுவும் இரண்டு முறை copy ஆகாது.
- இன்னும் கொண்டுவரப்படாதவை: journals, contra entries மற்றும் stock quantities.

### Settings (ஒரு முறை, உங்கள் IT நபருடன்)
- **Settings** tab-ல் Tally address, Tally-ல் உள்ளது போலவே சரியான company name, ledger names மற்றும் எதை sync செய்ய வேண்டும் என்பவை இருக்கும். Ledger names Tally-உடன் எழுத்துக்கு எழுத்து match ஆக வேண்டும்.
- **Overview** tab-ல் உள்ள **Test connection**, CRM Tally-ஐ அடைய முடிகிறதா என்று சரிபார்க்கும்.
- **How to connect** tab உங்கள் IT நபருக்கானது.
- Mode **Demo (practice Tally)** ஆக இருக்கும் வரை, உங்கள் உண்மையான books-க்கு எதுவும் போகாது.

## விரைவு உதவி

**என் password-ஐ எப்படி மாற்றுவது?**
**My account**-ஐ திறக்க menu-வின் கீழே உள்ள உங்கள் பெயரை கிளிக் செய்யுங்கள், உங்கள் தற்போதைய password-ஐயும் புதிய password-ஐ இரண்டு முறையும் டைப் செய்து, பிறகு **Change password**-ஐ கிளிக் செய்யுங்கள். எழுத்துக்கள் மற்றும் எண்களுடன் குறைந்தது 8 characters பயன்படுத்துங்கள். உங்கள் account-ல் sign in செய்துள்ள வேறு எந்த device-ம் sign out ஆகிவிடும்.

**ஒரு customer ஏற்கனவே பணம் கட்டியதாக சொல்கிறார், ஆனாலும் reminder வந்தது. என்ன ஆனது?**
அந்த payment அந்த invoice-க்கு எதிராக பதிவு செய்யப்படவில்லை போல. **Billing & outstanding**-ல் invoice-ஐ திறந்து, payment-ஐ பதிவு செய்யுங்கள் (அல்லது advance-ஐ apply செய்யுங்கள்), பிறகு customer-இடம் மன்னிப்பு கேளுங்கள். அந்த invoice-க்கு இனி reminders போகாது.

**ஒரு customer-க்கு என்ன email போனது என்று சரியாக பார்க்க முடியுமா?**
ஆம். **Email outbox**-ஐ திறங்கள், அல்லது அந்த invoice-க்கு அனுப்பிய reminders-ஐ பார்க்க invoice-ஐ திறங்கள்.

**Emails "sent" என்று இல்லாமல் "logged" என்று காட்டுகின்றன. ஏன்?**
கம்பெனியின் Office 365 mailbox இன்னும் connect செய்யப்படவில்லை. அது ஆகும் வரை, emails outbox-ல் பதிவு மட்டுமே செய்யப்படும். Mailbox details வந்தவுடன் Sirah Digital இதை on செய்யும்.

**ஒரு customer-க்கு statement of account எப்படி கொடுப்பது?**
**Billing & outstanding**-ல், customer-ன் receivables-ஐ திறங்கள். Statement-ஐ print செய்யலாம் அல்லது Excel-க்கு export செய்யலாம்.

**இன்னும் Tally-ல் invoices போட வேண்டுமா?**
இல்லை. CRM-ல் ஒரு முறை போடுங்கள், **Tally sync** அவற்றை post செய்யும். Section 5-ல் உள்ள table-ன் வலது பக்க column-ல் உள்ளவற்றை மட்டுமே, உதாரணமாக expenses, Tally-ல் போடுங்கள்.

**ஒரு sale CRM-ல் உள்ளது, ஆனால் Tally-ல் இல்லை. ஏன்?**
**Tally sync**-ஐ திறந்து **Run history**-ல் கடைசி run-ஐ பாருங்கள். ஒன்று அது fail ஆகியிருக்கும் (section 5-ல் உள்ளது போல சரிசெய்யுங்கள்), அல்லது sync off-ஆக இருக்கும், அல்லது invoice sync start date-க்கு முன் தேதியிடப்பட்டிருக்கும்.

**Post செய்த purchase bill-ஐ cancel செய்ய முடியுமா?**
முடியாது. Post செய்த bills-ஐ CRM-ல் cancel செய்ய முடியாது. Goods supplier-க்கு திரும்பி போயிருந்தால், bill-லிருந்து ஒரு **Return to vendor**-ஐ பதிவு செய்யுங்கள்: அது vendor-ன் open bills-க்கு எதிராக adjust செய்யக்கூடிய debit note ஆகும். வேறு எதற்கும், உங்கள் admin-இடம் பேசுங்கள்.

---

Sirah Digital தயாரித்தது · https://sirahdigital.in/
