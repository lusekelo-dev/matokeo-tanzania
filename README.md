# Matokeo Tanzania

Build a fast, mobile-first web application called "Tanzania Exam Results & School Rankings" modeled after a clean education portal (green and white color theme). 



Core Features & Pages:

1. Home / Rankings Dashboard:

   - Header with title "CSEE Evaluation Results" and a clean green/white navigation bar.

   - Filter bar with:

     * Dropdown to filter by Tanzanian Region (All Regions, Dar es Salaam, Kilimanjaro, Arusha, Mwanza, Mbeya, Morogoro, Kagera, etc.).

     * Dropdown to filter by Candidate Count ("All Schools", "40+ Candidates", "Under 40 Candidates").

     * Reset button.

     * Live search input to search by School Name or NECTA Centre Number (e.g., "S0239").

   - Main Rankings Table displaying columns: Position (POS), Centre Number, School Name, Region, Total Candidates, Division Summary (Div I, II, III, IV, 0), and Calculated GPA (4 decimal places, e.g., 1.2450).

   - Clicking any school row opens a School Detail view showing individual student index numbers, gender, division, points, and subject grades.



2. Automatic GPA & Ranking Engine:

   - Calculate School GPA on a 1.0000 to 5.0000 scale (lower is better) using the formula: ((Average Subject Grade Points + Average Division Points) / 2), where A/Div I = 1, B/Div II = 2, C/Div III = 3, D/Div IV = 4, F/Div 0 = 5. Exclude ABS, W, and I results from calculations.

   - Automatically rank schools from lowest GPA (Rank 1) to highest GPA whenever filters change.



3. Admin Data Upload Panel (/admin):

   - A simple password-protected admin page where I can upload a CSV or JSON file of scraped NECTA school and student results, which automatically updates the database and recalculates all school rankings.



4. Seed Data & Disclaimer:

   - Pre-populate the app with realistic sample data for 15 Tanzanian secondary schools (including S0239 St. Francis Girls, S5555 Kemebos, S0140 Mzumbe, S1601 Tengeru Boys) and 20 sample students per school so the site works immediately.

   - Include a clear footer disclaimer stating that rankings are unofficial evaluations and link to https://www.necta.go.tz/ for official results.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://matokeo-tanzania.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/318574a6-a362-5ba3-a378-38ca64046fa9).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
