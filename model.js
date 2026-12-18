/*
 * Scaling CHW impact: model logic.
 * Pure functions, no page code, so the same file runs in the browser and in Node tests.
 *
 * Pathway counted, per neighborhood and per year:
 *   CHW reach -> engagement -> Medicaid enrollment (or kept coverage) -> primary care access
 * Only impacts that follow from Medicaid coverage are counted.
 */
(function (root) {
  'use strict';

  // Every assumption the page can change. low / mid / high feed the scenario presets.
  var PARAMS = [
    // Workforce and cost
    { key: 'chws', group: 'Workforce and cost', label: 'CHWs doing coverage work with adults with diabetes', unit: 'count',
      min: 0, max: 10000, step: 25, low: 500, mid: 500, high: 500,
      source: 'Set by you. For scale: the CHW whitepaper plans 1,000 City-employed CHWs and 10,000 citywide by 2030, serving all conditions.' },
    { key: 'costPerChw', group: 'Workforce and cost', label: 'Fully loaded cost per CHW per year', unit: '$',
      min: 60000, max: 160000, step: 2500, low: 125000, mid: 112500, high: 100000,
      source: 'CHW whitepaper (DOHMH, 2025): $112,500 per CHW.' },
    { key: 'coverageTime', group: 'Workforce and cost', label: 'Share of CHW time on coverage outreach and enrollment', unit: '%',
      min: 0.05, max: 1, step: 0.05, low: 0.5, mid: 0.5, high: 0.5,
      source: 'Assumption. Only this share of each CHW\u2019s cost is charged to the coverage pathway.' },
    { key: 'claimMatch', group: 'Workforce and cost', label: 'Claim the federal Medicaid administrative match', unit: 'toggle',
      low: 1, mid: 1, high: 1,
      source: '42 CFR 433.15(b)(7): 50% federal match for Medicaid administration, including outreach and enrollment help.' },
    { key: 'matchRate', group: 'Workforce and cost', label: 'Federal match rate on coverage time', unit: '%',
      min: 0, max: 0.75, step: 0.05, low: 0.5, mid: 0.5, high: 0.5,
      source: '42 CFR 433.15(b)(7): 50%.' },

    // Who needs coverage help
    { key: 'under65', group: 'Who needs coverage help', label: 'Share of adults with diabetes aged 18 to 64', unit: '%',
      min: 0.3, max: 0.8, step: 0.05, low: 0.55, mid: 0.55, high: 0.55,
      source: 'Assumption. Most adults with diabetes aged 65+ have Medicare, so the model counts only those under 65.' },
    { key: 'uninsuredRel', group: 'Who needs coverage help', label: 'Uninsured rate among adults with diabetes, relative to all adults 19 to 64', unit: 'x',
      min: 0.4, max: 1.5, step: 0.05, low: 0.8, mid: 0.8, high: 0.8,
      source: 'Assumption. Uninsured rates by area come from Census ACS 2020\u20132024 (table B27010), adults 19 to 64.' },
    { key: 'eligible', group: 'Who needs coverage help', label: 'Share of uninsured who are eligible for Medicaid or the Essential Plan', unit: '%',
      min: 0.2, max: 0.9, step: 0.05, low: 0.6, mid: 0.6, high: 0.6,
      source: 'Assumption. Lower it to reflect immigration-status limits.' },
    { key: 'lossRisk', group: 'Who needs coverage help', label: 'Share of Medicaid enrollees who lose all coverage in a year', unit: '%',
      min: 0.02, max: 0.3, step: 0.01, low: 0.08, mid: 0.10, high: 0.14,
      source: 'National Medicaid enrollment records (T-MSIS, 2018): 12% of adult enrollees left Medicaid and re-enrolled within a year (KFF analysis of T-MSIS); 8.5% in MACPAC\u2019s analysis (2022). ASPE (2021): about 25% of enrollees changed coverage within a year, and 55% of those had a gap, about 14% in all.' },
    { key: 'preventable', group: 'Who needs coverage help', label: 'Share of those losses that help could prevent (paperwork, not eligibility)', unit: '%',
      min: 0.1, max: 0.9, step: 0.05, low: 0.5, mid: 0.5, high: 0.5,
      source: 'Assumption. ASPE (2021) describes most churn as administrative rather than a change in eligibility.' },
    { key: 'shock', group: 'Who needs coverage help', label: 'Added coverage gaps from federal policy changes', unit: '%',
      min: 0, max: 0.5, step: 0.05, low: 0, mid: 0, high: 0,
      source: 'Scenario. Raises the uninsured and coverage-loss pools. Nadhamuni et al. (2026 preprint) model the 2026 public charge rule with 10% of legal noncitizens and 25% of undocumented immigrants leaving or avoiding public coverage in their conservative scenario (30% and 42% in the aggressive one), lowering primary care access among NYC immigrants by 4 to 10%.' },

    // Process: reach to enrollment
    { key: 'contactsPerFte', group: 'Reach to enrollment', label: 'Adults with diabetes contacted per full-time coverage CHW per year', unit: 'count',
      min: 100, max: 1500, step: 25, low: 300, mid: 500, high: 800,
      source: 'Assumption. A full-time enroller typically assists several hundred people a year.' },
    { key: 'targeting', group: 'Reach to enrollment', label: 'Targeting: how much more often contacts find people with coverage gaps than at random', unit: 'x',
      min: 1, max: 10, step: 0.5, low: 1, mid: 3, high: 6,
      source: 'Assumption. Lists from clinics, H+H and the A1C Registry raise this; 1 means no targeting.' },
    { key: 'engagement', group: 'Reach to enrollment', label: 'Engagement: share of people reached who work with the CHW', unit: '%',
      min: 0.1, max: 1, step: 0.05, low: 0.4, mid: 0.6, high: 0.75,
      source: 'Assumption. Replace with program process data on contacts and engagement.' },
    { key: 'completion', group: 'Reach to enrollment', label: 'Enrollment: share of engaged people who complete enrollment or renewal', unit: '%',
      min: 0.1, max: 1, step: 0.05, low: 0.4, mid: 0.6, high: 0.75,
      source: 'Assumption. Replace with program process data on applications and approvals.' },
    { key: 'additional', group: 'Reach to enrollment', label: 'Share of enrollments that would not have happened without the CHW', unit: '%',
      min: 0.1, max: 1, step: 0.05, low: 0.3, mid: 0.5, high: 0.7,
      source: 'Assumption. The main source of uncertainty; trials of enrollment help find large but partial effects.' },
    { key: 'yearsCovered', group: 'Reach to enrollment', label: 'Added coverage-years per additional enrollment', unit: 'years',
      min: 0.25, max: 3, step: 0.25, low: 0.75, mid: 1, high: 1.5,
      source: 'Assumption. Renewal support lengthens this.' },

    // Primary care access
    { key: 'usualPlace', group: 'Primary care access', label: 'Gain in having a usual place of care, per coverage-year', unit: '%',
      min: 0, max: 0.5, step: 0.01, low: 0.13, mid: 0.24, high: 0.32,
      source: 'Cautious: ActionHealth NYC randomized trial among uninsured immigrant New Yorkers, +13.2 points in having a regular primary care provider (45% to 59%; Gruber et al. 2023), the primary care source used by Nadhamuni et al. (2026 preprint). Middle and optimistic: Oregon Health Insurance Experiment, +23.75 points (95% CI 15.44 to 32.06; Baicker et al., NEJM 2013).' },
    { key: 'visits', group: 'Primary care access', label: 'Added office visits per coverage-year', unit: 'count',
      min: 0, max: 6, step: 0.1, low: 0.9, mid: 2.7, high: 4.5,
      source: 'Oregon Health Insurance Experiment: +2.70 visits (95% CI 0.91 to 4.49). Baicker et al., NEJM 2013.' },

    // What coverage is worth
    { key: 'oop', group: 'What coverage is worth', label: 'Patient out-of-pocket savings per coverage-year', unit: '$',
      min: 100, max: 2000, step: 25, low: 215, mid: 600, high: 1100,
      source: 'Oregon: $215 average, over $1,000 for high users (Baicker 2013; J-PAL). Gotanda et al. (BMJ 2020): $122 out of pocket, $442 with premiums. The middle value assumes people with diabetes sit between the average and high users.' },
    { key: 'hhCost', group: 'What coverage is worth', label: 'Uncompensated care cost per uninsured patient at NYC Health + Hospitals', unit: '$',
      min: 2000, max: 9000, step: 100, low: 5300, mid: 5300, high: 5300,
      source: 'NYC Health + Hospitals: about $1.18 billion in care for about 223,000 uninsured patients, about $5,300 each.' },
    { key: 'diabetesMult', group: 'What coverage is worth', label: 'Diabetes cost multiplier', unit: 'x',
      min: 1, max: 4, step: 0.1, low: 1.5, mid: 2.6, high: 3.5,
      source: 'American Diabetes Association (2022 costs): people with diabetes have about 2.6 times the medical spending of those without.' },
    { key: 'hhUse', group: 'What coverage is worth', label: 'Share of uninsured adults with diabetes who get care at H+H or City-funded sites', unit: '%',
      min: 0.05, max: 0.8, step: 0.05, low: 0.2, mid: 0.35, high: 0.5,
      source: 'Assumption.' },
    { key: 'cityShare', group: 'What coverage is worth', label: 'Share of that cost the City bears after state and federal charity-care funds', unit: '%',
      min: 0.1, max: 1, step: 0.05, low: 0.5, mid: 0.7, high: 0.9,
      source: 'Assumption.' },
    { key: 'medicaidSpend', group: 'What coverage is worth', label: 'Medicaid spending per covered adult with diabetes per year', unit: '$',
      min: 2000, max: 25000, step: 500, low: 8000, mid: 12000, high: 16000,
      source: 'Assumption. ADA (2022): $19,736 per person with diabetes, all payers. Oregon: coverage raised spending by $1,172 a year for all adults.' },
    { key: 'federalShare', group: 'What coverage is worth', label: 'Federal share of that Medicaid spending', unit: '%',
      min: 0.5, max: 0.9, step: 0.05, low: 0.9, mid: 0.9, high: 0.9,
      source: '90% for adults covered through the ACA expansion; 50% for most others.' },
    { key: 'cityMedicaidShare', group: 'What coverage is worth', label: 'City share of new Medicaid spending', unit: '%',
      min: 0, max: 0.2, step: 0.01, low: 0, mid: 0, high: 0,
      source: 'New York caps the local share of Medicaid, so the City\u2019s added cost for new enrollees is close to zero.' },
    { key: 'hhMedicaidShare', group: 'What coverage is worth', label: 'Share of newly covered patients\u2019 Medicaid care delivered at H+H', unit: '%',
      min: 0.05, max: 0.8, step: 0.05, low: 0.25, mid: 0.35, high: 0.45,
      source: 'Assumption. Many people who get care at H+H while uninsured keep going there once covered, often through MetroPlusHealth.' },

    // Complications prevented
    { key: 'compAdmits', group: 'Complications prevented', label: 'Avoidable hospital stays prevented per coverage-year', unit: 'rate',
      min: 0, max: 0.1, step: 0.005, low: 0.005, mid: 0.02, high: 0.04,
      source: 'Assumption. MACPAC (2022): after a Medicaid coverage gap, admissions for short-term diabetes complications rise 130% (gaps under 30 days) to 377% (6 to 12 months), and heart failure admissions 106% to 892%. Oregon found no clear drop in hospital use within two years, so the cautious value is near zero.' },
    { key: 'compCost', group: 'Complications prevented', label: 'Cost of an avoidable hospital stay', unit: '$',
      min: 5000, max: 50000, step: 1000, low: 25000, mid: 25000, high: 25000,
      source: 'NYS SPARCS 2024 inpatient discharges: a cardiometabolic stay for a self-pay adult in NYC cost about $25,000 (imputed cost).' },
    { key: 'edSave', group: 'Complications prevented', label: 'Emergency department savings per coverage-year', unit: '$',
      min: 0, max: 600, step: 10, low: 0, mid: 170, high: 400,
      source: 'ActionHealth NYC trial: help getting primary care cut emergency visits 21% and saved about $195 per person over 14 months, $477 for high-risk patients (Gruber et al. 2023). Oregon found coverage raised emergency visits (Taubman et al., Science 2014), so the cautious value is zero.' },

    // Benchmark
    { key: 'benchmarkRoi', group: 'Whitepaper benchmark', label: 'Return per $1 of CHW cost in the 10,000 CHWs whitepaper', unit: 'x',
      min: 1, max: 9, step: 0.01, low: 2.47, mid: 2.47, high: 2.47,
      source: 'DOHMH, Community health workers at scale in NYC (2025), citing IMPaCT: $2.47 back to Medicaid for every $1 (Kangovi et al., Health Affairs 2020). The whitepaper uses $2 to $9 for intensive CHW work and $1 to $1.50 for broader work. Shown for comparison only; it is not used in the model.' },

    // Allocation
    { key: 'allocation', group: 'Where CHWs work', label: 'How CHWs are spread across areas', unit: 'choice',
      options: [
        { value: 'gap', label: 'In proportion to people with coverage gaps' },
        { value: 'need', label: 'Weighted to coverage gaps and poor A1C control' },
        { value: 'diabetes', label: 'In proportion to adults with diabetes' },
        { value: 'equal', label: 'The same number in every area' }
      ],
      low: 'gap', mid: 'gap', high: 'gap',
      source: 'Set by you.' }
  ];

  function defaults(level) {
    var p = {};
    PARAMS.forEach(function (d) { p[d.key] = d[level || 'mid']; });
    return p;
  }

  // People in each neighborhood with a coverage gap that a CHW could close.
  function pools(n, p) {
    var adults = n.diabetes * p.under65;
    var shock = 1 + p.shock;
    var uninsured = Math.min(adults * (n.uninsuredPct / 100) * p.uninsuredRel * shock, adults);
    var newEligible = uninsured * p.eligible;
    var onMedicaid = adults * (n.medicaidPct / 100);
    var atRisk = onMedicaid * Math.min(p.lossRisk * shock, 1) * p.preventable;
    return { adults: adults, uninsured: uninsured, newEligible: newEligible, atRisk: atRisk, gap: newEligible + atRisk };
  }

  function weights(rows, p) {
    return rows.map(function (r) {
      if (p.allocation === 'equal') return 1;
      if (p.allocation === 'diabetes') return r.pool.adults;
      if (p.allocation === 'need') return r.pool.gap * (r.n.a1cOver9Pct / 13.9);
      return r.pool.gap;
    });
  }

  // Per-neighborhood and citywide results for one set of assumptions.
  function run(neighborhoods, p) {
    var rows = neighborhoods.map(function (n) { return { n: n, pool: pools(n, p) }; });
    var w = weights(rows, p);
    var wsum = w.reduce(function (a, b) { return a + b; }, 0) || 1;

    var perCovYearCity = p.hhCost * p.diabetesMult * p.hhUse * p.cityShare;
    var tot = {
      chws: p.chws, adults: 0, gap: 0, reached: 0, engaged: 0, enrolled: 0, additional: 0, coverageYears: 0,
      usualPlace: 0, visits: 0, patient: 0, cityUncomp: 0, cityMedicaid: 0, medicaidDollars: 0, federalDollars: 0,
      hhMedicaid: 0, compTotal: 0, compCity: 0
    };
    // Complication costs that coverage and primary care prevent, per coverage-year. Without the CHW the person
    // would have been uninsured, so these costs sit inside the uncompensated care avoided; the City's part is
    // shown as a slice of it, never added on top.
    var compPerCy = p.compAdmits * p.compCost + p.edSave;

    rows.forEach(function (r, i) {
      var chws = p.chws * w[i] / wsum;
      var fte = chws * p.coverageTime;
      var contacts = fte * p.contactsPerFte;
      // Saturation: share of people with gaps reached falls off as contacts approach the neighborhood's size.
      var reachShare = r.pool.adults > 0 ? 1 - Math.exp(-p.targeting * contacts / r.pool.adults) : 0;
      var reached = r.pool.gap * reachShare;
      var engaged = reached * p.engagement;
      var enrolled = engaged * p.completion;
      var additional = enrolled * p.additional;
      var cy = additional * p.yearsCovered;
      r.out = {
        chws: chws, contacts: contacts, reachShare: reachShare, reached: reached, engaged: engaged,
        enrolled: enrolled, additional: additional, coverageYears: cy,
        usualPlace: cy * p.usualPlace, visits: cy * p.visits,
        patient: cy * p.oop, cityUncomp: cy * perCovYearCity,
        cityMedicaid: cy * p.medicaidSpend * p.cityMedicaidShare,
        medicaidDollars: cy * p.medicaidSpend, federalDollars: cy * p.medicaidSpend * p.federalShare,
        hhMedicaid: cy * p.medicaidSpend * p.hhMedicaidShare,
        compTotal: cy * compPerCy,
        compCity: Math.min(cy * compPerCy * p.hhUse * p.cityShare, cy * perCovYearCity),
        gapClosedShare: r.pool.gap > 0 ? additional / r.pool.gap : 0
      };
      tot.adults += r.pool.adults; tot.gap += r.pool.gap; tot.reached += reached; tot.engaged += engaged;
      tot.enrolled += enrolled; tot.additional += additional; tot.coverageYears += cy;
      tot.usualPlace += r.out.usualPlace; tot.visits += r.out.visits; tot.patient += r.out.patient;
      tot.cityUncomp += r.out.cityUncomp; tot.cityMedicaid += r.out.cityMedicaid;
      tot.medicaidDollars += r.out.medicaidDollars; tot.federalDollars += r.out.federalDollars;
      tot.hhMedicaid += r.out.hhMedicaid; tot.compTotal += r.out.compTotal; tot.compCity += r.out.compCity;
    });

    var gross = p.chws * p.costPerChw * p.coverageTime;
    var match = p.claimMatch ? gross * p.matchRate : 0;
    var netCity = gross - match;
    var cityBenefit = tot.cityUncomp - tot.cityMedicaid;
    tot.grossCost = gross;
    tot.federalMatch = match;
    tot.netCityCost = netCity;
    tot.cityNet = cityBenefit - netCity;
    tot.cityReturn = netCity > 0 ? cityBenefit / netCity : null;
    tot.patientPlusCityReturn = gross > 0 ? (tot.patient + cityBenefit) / gross : null;
    tot.costPerCoverageYear = tot.coverageYears > 0 ? netCity / tot.coverageYears : null;
    tot.gapClosedShare = tot.gap > 0 ? tot.additional / tot.gap : 0;
    tot.perCovYearCity = perCovYearCity;
    tot.cityBenefit = cityBenefit;
    // Dollars back to the City and H+H per $1 of CHW cost: federal match plus uncompensated care avoided.
    tot.cityBackPerDollar = gross > 0 ? (match + cityBenefit) / gross : null;
    tot.benchmarkReturn = gross * p.benchmarkRoi;
    return { rows: rows, total: tot };
  }

  // Citywide results across a range of workforce sizes, for the saturation chart.
  function curve(neighborhoods, p, maxChws, step) {
    var pts = [];
    for (var c = 0; c <= maxChws; c += step) {
      var q = Object.assign({}, p, { chws: c });
      var t = run(neighborhoods, q).total;
      pts.push({ chws: c, coverageYears: t.coverageYears, gapClosedShare: t.gapClosedShare,
        cityNet: t.cityNet, patient: t.patient, usualPlace: t.usualPlace, netCityCost: t.netCityCost,
        cityBenefit: t.cityUncomp - t.cityMedicaid });
    }
    return pts;
  }

  // Two significant figures for counts and dollars; whole numbers for percentages.
  function sig2(x) {
    if (x === null || x === undefined || !isFinite(x)) return '\u2013';
    var a = Math.abs(x);
    if (a === 0) return '0';
    var d = Math.pow(10, Math.floor(Math.log10(a)) - 1);
    return Math.round(x / d) * d;
  }
  function fmtNum(x) {
    var v = sig2(x);
    if (typeof v === 'string') return v;
    var a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e9) return s + trim(a / 1e9) + 'b';
    if (a >= 1e6) return s + trim(a / 1e6) + 'm';
    if (a >= 1e4) return s + trim(a / 1e3) + 'k';
    if (a >= 1000) return s + Math.round(a).toLocaleString('en-US');
    return s + trim(a);
  }
  function trim(v) { return String(Math.round(v * 100) / 100); }
  function fmtMoney(x) {
    var s = fmtNum(x);
    if (s === '\u2013') return s;
    return s.charAt(0) === '-' ? '-$' + s.slice(1) : '$' + s;
  }
  function fmtPct(x) { return (x === null || !isFinite(x)) ? '\u2013' : Math.round(x * 100) + '%'; }
  function fmtRatio(x) { if (x === null || !isFinite(x)) return '\u2013'; var v = sig2(x); return trim(v); }

  var api = { PARAMS: PARAMS, defaults: defaults, pools: pools, run: run, curve: curve,
    fmtNum: fmtNum, fmtMoney: fmtMoney, fmtPct: fmtPct, fmtRatio: fmtRatio, sig2: sig2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ScalingModel = api;
})(this);
