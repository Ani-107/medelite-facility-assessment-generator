# Medelite Facility Assessment Report Generator

MVP web application for the Medelite technical case study. The app lets a user enter a nursing home CMS Certification Number (CCN), pulls public CMS Provider Data Catalog records, combines them with manual Medelite operational inputs, and downloads a polished facility assessment PDF.

Live app: https://medelite-facility-assessment-mekala.netlify.app

## Live MVP Features

- Dynamic CCN lookup against CMS Provider Information.
- Facility name override for Medelite internal display names.
- Manual operational inputs for EMR, current census, patient type, Medelite coverage history, provider performance, and medical coverage.
- PDF export with the required `INFINITE — Managed by MEDELITE` branding.
- Clickable Medicare Care Compare source link generated from the entered CCN.
- Invalid CCN and missing-data handling.
- Bonus hospitalization and emergency department metrics from CMS Claims Quality Measures and State US Averages when available.

## CMS Sources

The implementation uses the CMS Provider Data Catalog datastore API:

- Provider Information: `4pq5-n9py`
- Medicare Claims Quality Measures: `ijh5-nb2v`
- State US Averages: `xcdc-v8bm`

Primary Provider Information fields:

- `cms_certification_number_ccn`
- `provider_name`
- `provider_address`
- `citytown`
- `state`
- `zip_code`
- `number_of_certified_beds`
- `overall_rating`
- `health_inspection_rating`
- `staffing_rating`
- `qm_rating`

## Validation Target

Use CCN `686123` for Kendall Lakes Healthcare and Rehab Center.

The static sample PDF provided in the case materials may not exactly match the live CMS API because CMS data refreshes over time. This app intentionally uses live CMS Provider Data Catalog values and documents that assumption.

## Local Run

This is a static site with a tiny local proxy helper so the CMS API works during local development. From the project folder, run:

```bash
node local-server.js
```

Then open:

```text
http://localhost:4173
```

## Deployment

The app is configured for Netlify:

- Publish directory: `.`
- Functions directory: `netlify/functions`

The Netlify function is a fallback CMS proxy. The frontend first tries the CMS API directly and uses the function if browser CORS behavior blocks the direct request.
