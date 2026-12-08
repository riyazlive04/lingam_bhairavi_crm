# Linga Bhairavi CRM: features from the 2 December meeting

Prepared by Sirah Digital for Linga Bhairavi Enterprise, Hosur · 8 December 2026

## 1. Summary

The review meeting on 2 December asked for two things. Both are built. We also finished the survey drawings and photos asked for on 30 November.

| No. | What you asked | Asked on | Result |
| --- | --- | --- | --- |
| REQ‑068 | Tamil Nadu Fire Act next to NBC; Karnataka NBC only | 2 December | Built; needs the TN rule table from you |
| REQ‑070 | Proper training and study material per role | 2 December | Partly: gaps listed below |
| REQ‑069 | Drawings and site photos on the survey | 30 November | Works |

These features are in version 4, which goes live after your review.

## 2. Before you start testing

- **Logins** (password for all: **Demo@123**): Owner admin@lbe.demo · Site Engineer engineer@lbe.demo · Store store@lbe.demo.
- **Menu names** in the steps are the names in the left menu, for example **Site survey & NBC** or **Help**.
- **Found a problem?** Note the number (for example REQ‑068), the login you used and what you saw, and send it to us with a screenshot.

## 3. The features

### REQ‑068 · Tamil Nadu Fire Act next to NBC; Karnataka NBC only

**You asked (Jagan, 2 December):** Tamil Nadu sites must follow the TN Fire Act as well as NBC; Karnataka sites follow NBC only.

**What we built**
- Each site survey has a **State** field.
- The rule table takes state rules: a rule with **Applies in = Tamil Nadu** and **Source name = TN Fire Act** is shown next to NBC on Tamil Nadu surveys. The two are never mixed: where they differ, the Owner picks.
- Until the TN rules are entered, a Tamil Nadu survey says so plainly, so nobody relies on NBC alone by mistake.
- Karnataka and other states use NBC only.

**How to test it** (Owner)
1. Open **Site survey & NBC**, click **New site survey**, set **State** to **Tamil Nadu**, pick an occupancy and height, and save.
2. Do the same with **State** set to **Karnataka**.
3. Open each survey and read the fire-system recommendation.
4. Open the rule table from **Site survey & NBC** and read the blue note at the top.

**You should see**
- Tamil Nadu survey: NBC systems, plus the note "No TN Fire Act rules loaded yet. NBC only: check the TN Fire Act by hand."
- Karnataka survey: NBC systems only, no TN note.
- Rule table: "No state rules yet. Add TN Fire Act rows with Applies in = Tamil Nadu".

**We need from you:** the TN Fire Act rule table (systems required by occupancy and height). Once it is entered, Tamil Nadu surveys show TN Fire Act and NBC side by side.

<!-- shots: acceptance-shots/survey-rules.jpg = Rule table, with the note on state rules | acceptance-shots/survey-recommendation.jpg = Survey recommendation by occupancy and height -->

### REQ‑070 · Proper training and study material per role

**You asked (2 December):** proper training material so each staff member can learn their own part of the system.

**What we built**
- Six training videos in **Help**, one per role (Owner / Admin, Sales, Purchase, Accounts, Site Engineer, Store), with English captions.
- A printable step-by-step guide (SOP) for each role.

**How to test it** (any login)
1. Open **Help** and scroll to **Training videos**.
2. Play your role's video.
3. Open the printable SOP for the same role and print it or save it as PDF.

**You should see:** a video and an SOP for each of the six roles.

**Still to do:**
- One video's captions do not match its screen.
- The SOPs do not yet cover the site survey, purchase advisor, estimate and security check.
- There is no voice-over and no Tamil version yet.

<!-- shots: acceptance-shots/training.jpg = Training videos in Help -->

### REQ‑069 · Drawings and site photos on the survey

**You asked (30 November):** keep the drawings and site photos with the survey.

**What we built**
- PDFs and photos can be added to each survey, from a phone or a computer.
- Phone photos are made smaller automatically (a 13.6 MB photo became 1.3 MB), so they upload quickly on mobile data.
- Wrong file types (Word, zip) and PDFs over 4 MB are refused.
- Store staff cannot open survey files.

**How to test it** (Site Engineer, best on a phone)
1. Open a survey, find **Drawings and photos** and tap **Add drawings or photos**.
2. Add a phone photo and a PDF drawing.
3. Try a Word or zip file.
4. Log in as Store and try to open the same survey.

**You should see:** the photo and PDF listed on the survey; the Word or zip file refused; Store has no access.

<!-- shots: acceptance-shots/survey-files.jpg = Drawings and photos on a survey -->

## 4. What we need from you

1. **TN Fire Act rule table**, to complete REQ‑068.
2. **Your feedback on the training videos and SOPs**, and whether you want Tamil versions or a voice-over, to complete REQ‑070.
