// App-wide settings. Edit freely.
window.R = window.R || {};
R.config = {
  // Backend URL. '' = same server that serves this page (python backend). When the page is opened
  // as a file (file://) there is no server, so the app falls back to the offline demo.
  apiBase: location.protocol === 'file:' ? null : '',
  // Team pupil API on Hugging Face (U-Net + MobileNetV2, Kelvin's model, Gavinn's Space). Used first for the
  // eye video; if it can't be reached the app falls back to apiBase, then to the offline demo. null = off.
  pupilApi: 'https://blaziooon-reflex.hf.space',
  flashOnMs: 1000,           // sent with recordings so the API can place the flash if it can't see it
  recordSeconds: 4,          // eye recording length
  flashOn: 1.0, flashOff: 2.0, // flash window inside the recording (seconds)
  game: { speedTargets: 12, warmup: 2, focusShapes: 16, goShare: 0.65, minWait: 500, maxWait: 1300, shapeTimeout: 900 },
};
// Reference values used in Population mode: [mean, sd]. PROTOTYPE values, to be replaced with the
// literature table the report team collects (see the report, Methodology).
R.POP = { rtMean:[360,55], rtSD:[45,15], acc:[96,5], latency:[230,30], amplitude:[33,7], mcv:[110,25], mdv:[50,15] };
R.HIGHER_IS_WORSE = { rtMean:true, rtSD:true, acc:false, latency:true, amplitude:false, mcv:false, mdv:false };
R.LABEL = { rtMean:['Avg reaction','ms'], rtSD:['Consistency (SD)','ms'], acc:['Focus accuracy','%'], latency:['Pupil latency','ms'], amplitude:['Constriction','%'], mcv:['Max constriction speed','%/s'], mdv:['Re-dilation speed','%/s'] };
R.PUPIL_KEYS = ['latency','amplitude','mcv','mdv'];
R.GAME_KEYS = ['rtMean','rtSD','acc'];
// Danger signs (red flags), adapted from the SCAT6 / CRT6 red-flag lists. Any one = stop and call for help.
R.RED_FLAGS = [
  'Neck pain or tenderness', 'Double vision', 'Weakness, tingling or burning in arms or legs',
  'Severe or increasing headache', 'Seizure or convulsion', 'Lost consciousness',
  'Getting more confused, drowsy or hard to wake', 'Vomiting', 'Increasingly restless, agitated or aggressive',
];
R.REC = {
  CLEAR: 'No signs found by this test. It cannot rule out a concussion. Keep watching: symptoms can appear hours later.',
  MONITOR: 'Keep the athlete on the sideline. Re-test in 15 minutes and watch for headache, nausea, or confusion.',
  REMOVE: 'Stop play now. The athlete must not return today and should be seen by a doctor.'
};
