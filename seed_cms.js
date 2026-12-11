/**
 * CMS seed script — upserts all required cms_blocks into Supabase.
 *
 * Run: SUPABASE_SERVICE_ROLE_KEY=<key> node seed_cms.js
 *
 * Each domain (vision, auditory, tactile, mobility, language, hand) needs
 * 7 grade-specific blocks. Keys must match exactly what lib/narrative.ts
 * passes to getCmsText(): domain_note_{domain}_{grade}
 *
 * The placeholder {name} is replaced with the child's name.
 * The placeholder {domain} is replaced with the competence name (e.g. "visual").
 */
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://xragqqjmctpwgvyqxjet.supabase.co';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseKey) {
  console.error('ERROR: SUPABASE_SERVICE_ROLE_KEY environment variable is required.');
  console.error('Run: SUPABASE_SERVICE_ROLE_KEY=<key> node seed_cms.js');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

const DOMAINS = [
  { code: 'vision',    name: 'Visual' },
  { code: 'auditory',  name: 'Auditory' },
  { code: 'tactile',   name: 'Tactile' },
  { code: 'mobility',  name: 'Mobility' },
  { code: 'language',  name: 'Language' },
  { code: 'hand',      name: 'Manual' },
];

const GRADE_TEMPLATES = {
  excellent: (domainName) =>
    `{name} shows excellent, far-beyond-age progress in the ${domainName} competence.`,

  a_plus_plus: (domainName) =>
    `{name} demonstrates a much-beyond-age progress in the ${domainName} competence. This is a very positive sign. Continued support and consistent routine at this crucial juncture will enhance this progress further. Please follow the recommendations given in the overall result section of this report.`,

  a_plus: (domainName) =>
    `{name} demonstrates beyond-age progress in the ${domainName} competence. This is an encouraging sign. Continued support and consistent routine at this crucial juncture will enhance this progress further. Please follow the recommendations given in the overall result section of this report.`,

  a: (domainName) =>
    `{name} demonstrates age appropriate progress in the ${domainName} competence. Continued support and consistent routine at this crucial juncture will accelerate the progress further. Please follow the recommendations given in the 'overall result' section of this report.`,

  a_minus: (domainName) =>
    `{name} is slightly below age appropriate progress in the ${domainName} competence, with a few milestones still to cover. Consistent practice at home will help close the gap. Please scan the QR code here to access the FREE video.`,

  a_minus_minus: (domainName) =>
    `{name} falls under a mild developmental gap category in the ${domainName} competence. This indicates that there is a need for ongoing support to help {name} thrive in the ${domainName} competence. Our activities library has the appropriate video to guide you to conduct the necessary simple activities with the child right at home. Please scan the QR code here to access the FREE video.`,

  very_weak: (domainName) =>
    `{name} shows a significant developmental gap in the ${domainName} competence and would benefit from focused support and consistent practice. Please follow the recommendations given in the overall result section of this report.`,

  extremely_weak: (domainName) =>
    `{name} shows an extremely significant developmental gap in the ${domainName} competence and needs prompt, structured support. Please discuss the next steps with a qualified child-development professional.`,

  severely_weak: (domainName) =>
    `{name} shows a severe developmental gap in the ${domainName} competence and needs immediate, intensive support. Please arrange a prompt discussion with a qualified child-development professional.`,
};

const GRADE_DESCRIPTIONS = {
  excellent:   'Excellent — shown when score is above 140%',
  a_plus_plus: 'Grade: A++ (Highly Advanced) — shown when score > 120%',
  a_plus:      'Grade: A+ (Advanced) — shown when score 101–120%',
  a:           'Grade: A (On Track) — shown when score is exactly 100%',
  a_minus:     'Grade: A- (Slightly Below) — shown when score >80% and below 100%',
  a_minus_minus: 'Grade: A- - (Mild Gap) — shown when score >60–80%',
  very_weak:   'Very weak — shown when score >40–60%',
  extremely_weak: 'Extremely weak — shown when score >20–40%',
  severely_weak: 'Severely weak — shown when score 0–20%',
};

async function run() {
  const blocks = [];

  // Per-domain, per-grade blocks
  for (const domain of DOMAINS) {
    for (const [grade, templateFn] of Object.entries(GRADE_TEMPLATES)) {
      blocks.push({
        id: `domain_note_${domain.code}_${grade}`,
        description: `${domain.name} Competence · ${GRADE_DESCRIPTIONS[grade]}`,
        content: templateFn(domain.name.toLowerCase()),
      });
    }
  }

  // General blocks
  blocks.push({
    id: 'report_disclaimer',
    description: 'Disclaimer shown at the bottom of Page 5 of every report.',
    content: `This is a developmental screening tool, not a diagnosis. It is based on parent report and is designed to show where a child may benefit from extra support or a closer look by a professional. It cannot diagnose any condition. If you have concerns about your child's development, speak to your doctor, whatever this report says.`,
  });

  blocks.push({
    id: 'report_overall_summary_excellent',
    description: 'The overall summary sentence when the overall score is above 140% ("Excellent"). Variables: {name}, {age}.',
    content: 'The KECCTRA report indicates that {name} is developing excellently, far beyond expectation for his/her age.',
  });

  blocks.push({
    id: 'report_lagging_recommendation',
    description: 'Opening sentence of the overall recommendation (final page), shown only when milestones below the age line are unfilled. Variables: {name}, {milestones}, {plural}.',
    content: '{name} needs to urgently work on milestone{plural} {milestones} to cover up the lag using the videos given in the summary of the relevant competence.',
  });

  blocks.push({
    id: 'report_milestone_source',
    description: 'Second paragraph of the report disclaimer: where the milestones come from.',
    content: 'Milestones adopted from the Glenn Doman Brain Development Profile.',
  });

  const guideDefaults = [
    ['report_guide_title', 'UNDERSTANDING KECCT REPORT', 'Heading of the parent guide on report page 2.'],
    ['report_guide_1', 'Please check the details on page 1 and ensure the same are correct.', 'Parent guide point 1 (page 2).'],
    ['report_guide_2', 'The child’s age is marked on the report as the dotted line. The competencies derived from the answers to the questionnaire are displayed as the coloured / shaded portions under related competency column.', 'Parent guide point 2 (page 2).'],
    ['report_guide_3', 'Page 2 shows the overall competencies spectrum of the child. The score of all the six competencies is given in the last row under the individual competency. The combined overall score and grade is given on the right side top corner, as per the following legend.', 'Parent guide point 3 (page 2); the legend below it comes from report_guide_legend.'],
    ['report_guide_legend', 'A++|120-140%\nA+|100-120%\nA|100%\nA-|80-100%\nA- -|60-80%', 'Grade legend printed under parent guide point 3. One "grade|range" pair per line.'],
    ['report_guide_4', 'Wherever a lag is detected in any competency milestone/s, the relevant QR is given in the summary. Scanning the QR will open the video which explains the activities to be done to cover up the lag.', 'Parent guide point 4 (page 2).'],
    ['report_guide_5', 'While working to cover up the lag/s, the parents can join the child in the relevant Kaushalya Genius Kid Program course by scanning the QR code on the last page of this report under the recommendation. The course begins with a 7 days free demo.', 'Parent guide point 5 (page 2).'],
  ];
  for (const [id, content, description] of guideDefaults) blocks.push({ id, description, content });
  // School-branded report copy (migration 0038). Variables: {name}, {phase}, {school}, {coordinator_phone}.
  const schoolDefaults = [
    ['report_title_school', "{name}'S ECCTRACTION PLAN (PHASE {phase})", 'Page 1 heading on a school-branded report. Variables: {name}, {phase}.'],
    ['report_guide_title_school', 'UNDERSTANDING ECCT REPORT', 'Heading of the parent guide on page 2 of a school-branded report.'],
    ['report_guide_5_school', 'While working to cover up the lag/s, the parents can join {name} in the age-appropriate class at any branch of {school} by contacting the Admissions Coordinator ({coordinator_phone}). Details are given on the last page of this report under the recommendation, where you can also scan the QR code to listen to the introductory talk about the school.', 'Parent guide point 5 (page 2) on a school-branded report. Variables: {name}, {school}, {coordinator_phone}.'],
    ['report_school_recommendation', "For further enhancement of {name}'s IQ and all-round growth, you may join {name} in the appropriate grade at {school}. Please contact the Admissions Coordinator on {coordinator_phone}, or scan the QR code to listen to the introductory talk about the school.", 'Replaces the course paragraph under Recommendation (last page) on a school-branded report. Variables: {name}, {school}, {coordinator_phone}.'],
  ];
  for (const [id, content, description] of schoolDefaults) blocks.push({ id, description, content });
  blocks.push({
    id: 'report_medical_consultation',
    description: "Shown under a competence graded Very weak or lower. Variables: {name}, {domain}.",
    content: "We recommend an immediate medical consultation for {name}'s {domain} competence.",
  });
  blocks.push({
    id: 'report_milestone_order',
    description: "Shown when a competence has two milestone videos. Variables: {lower}, {higher}.",
    content: "First cover the lag of milestone {lower}, then move on to cover the lag of milestone {higher}.",
  });

  console.log(`Seeding ${blocks.length} CMS blocks...`);

  for (const block of blocks) {
    const { error } = await supabase
      .from('cms_blocks')
      .upsert(block, { onConflict: 'id' });

    if (error) {
      console.error(`FAILED: ${block.id} —`, error.message);
    } else {
      console.log(`OK: ${block.id}`);
    }
  }

  console.log('\nDone! Total blocks:', blocks.length);
  console.log('Expected: 42 domain blocks + disclaimer + lagging recommendation + milestone source = 45 blocks');
}

run().catch(console.error);
