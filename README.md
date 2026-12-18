# Scaling CHW impact

An interactive planning model of what community health workers (CHWs) helping New Yorkers get and keep Medicaid could mean for patients, the City and primary care access. Diabetes is the test case, with results for each of NYC's 34 UHF neighborhoods or 59 community districts, and a view of where adding CHWs stops adding much (saturation).

Open `index.html` in a browser, or publish the repository with GitHub Pages. There is no build step and nothing loads from outside the repository.

## The pathway

Each year of CHW coverage work is followed through four steps, and every rate is a slider:

1. **Reach**: CHWs contact adults with diabetes aged 18 to 64. Targeting raises the share of contacts who have a coverage gap. Reach saturates as contacts approach the number of adults with diabetes in a neighborhood.
2. **Engagement**: a share of people reached work with the CHW.
3. **Medicaid enrollment**: a share of engaged people complete enrollment or renewal; only the share that would not have happened without the CHW is counted.
4. **Primary care access**: each added coverage-year raises the chance of having a usual place of care and adds office visits, at the Oregon Health Insurance Experiment's rates.

Only impacts of Medicaid enrollment are counted: primary care access, patient out-of-pocket savings, City uncompensated care avoided, and new Medicaid dollars to NYC providers. Other CHW work (bills, care coordination, social needs, fewer admissions from closer diabetes management) is left out on purpose.

The process rates are placeholders meant to be replaced with DOHMH coverage program process measures (contacts, engagement, applications and renewals completed, coverage kept at 12 months).

## Files

| File | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The page |
| `model.js` | The model: every assumption with its range, presets and source, and the calculations. Runs in Node too. |
| `data/uhf34_diabetes_2022.csv` | Adults with diabetes and prevalence by UHF34, from the 2025 diabetes report to the City Council (CHS 2022) |
| `data/uhf42_a1c_2022.csv` | A1C above 9% among adults with diabetes by UHF42 (A1C Registry 2022), from the Health Department's Environment & Health Data Portal ([nychealth/EHDP-data](https://github.com/nychealth/EHDP-data), indicator 2466) |
| `data/uhf34_a1c_2022.csv` | The same, averaged to UHF34 weighted by adults with diabetes |
| `data/cd_estimates_2022.csv` | Community district estimates: adults with diabetes, prevalence, coverage and A1C. Diabetes is shared from UHF34 to ZIP areas by adults 19 to 64, so these are estimates, not survey results |
| `data/modzcta_to_cd.csv` | Share of each modified ZCTA's land area in each community district |
| `data/cd.geojson` | Community district boundaries from nychealth/EHDP-data |
| `data/uhf34_coverage_acs2024.csv` | Uninsured and Medicaid-only adults 19 to 64 by UHF34, Census ACS 2020 to 2024 table B27010, summed from ZCTAs |
| `data/zcta_to_uhf34.csv` | ZCTA to UHF34 assignment (by modified ZCTA center) |
| `data/uhf34.geojson` | UHF34 boundaries from [nycehs/NYC_geography](https://github.com/nycehs/NYC_geography) |
| `data/data.js` | The CSVs and boundaries bundled for the page; rebuild with `python3 scripts/build_data.py data` |
| `data/acs_raw.txt` | ACS 2020 to 2024 B27010 extract for NYC ZCTAs and counties: geography, adults 19 to 64, Medicaid only, uninsured |
| `tests/model.test.js` | Checks on the model; run `node tests/model.test.js` |
| `scripts/prep.py` | Builds the coverage table, the crosswalk and the boundary file from NYC_geography and the ACS extract |
| `scripts/prep_cd.py` | Builds the community district estimates and the A1C files; run as `python3 scripts/prep_cd.py <NYC_geography> <EHDP-data> data` |

The page's **Download CSV for Datawrapper** button saves neighborhood results for the current settings, with the assumptions listed at the end.

## Numbers

Counts and dollars are rounded to two significant figures and percentages to the nearest whole percent.

## Caveats

This is a planning model, not a forecast. Results move most with the added-effect and targeting assumptions. See the About and methods tab for sources and limits.
