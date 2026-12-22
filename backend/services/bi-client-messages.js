/**
 * What a client is told when their data file is refused or their load fails.
 *
 * The pipeline's reasons are written for the admin: English, technical, sometimes a
 * database error. The client needs the cause in plain French and what to do next. The
 * admin keeps the technical reason (the upload's errorMessage, the job, the timeline);
 * the client sees this translation instead (GET /api/bi-requests/:id for a client, the
 * client notifications).
 *
 * A reason the pipeline already writes for the client (the version and shop checks) is
 * passed through. Anything unknown becomes a general message: a technical detail is never
 * shown to a client.
 */

const REEXPORT = "Refaites l'export depuis le bouton « Export BI » de votre POS, puis renvoyez le fichier sans le modifier.";

const RULES = [
  // Already written for the client (bi-schema-registry.js, etl-pipeline.js _assertSameShop).
  { test: /autre établissement|version (trop ancienne|du POS plus récente)|Version d'export illisible/, say: (m) => m },
  {
    test: /Cannot read ZIP|unsafe path|leaves the extraction folder|is a link|ZIP has \d+ entries|declares more than|expands to more than/i,
    say: () => `Ce fichier n'est pas une archive d'export lisible (fichier ZIP abîmé, modifié ou trop volumineux). ${REEXPORT}`,
  },
  {
    test: /metadata\.json not found/i,
    say: () => `Ce fichier ZIP ne vient pas de l'export BI du POS (la fiche de description de l'export manque). ${REEXPORT}`,
  },
  {
    test: /Required dataset "([^"]+)" not found/i,
    say: (m, g) => `Le fichier « ${g[1]} » manque dans l'export. ${REEXPORT}`,
  },
  {
    test: /Missing required column "([^"]+)" in ([^\s;]+\.csv)/i,
    say: (m, g) => `Le fichier « ${g[2]} » de l'export est incomplet (colonne « ${g[1]} » absente). Mettez le POS à jour, puis refaites l'export.`,
  },
  {
    test: /has more than \d+ rows/i,
    say: () => "L'export dépasse la taille que nous traitons en une fois. Contactez le support : nous le chargerons pour vous.",
  },
  {
    test: /Type validation failed for ([^\s]+\.csv)/i,
    say: (m, g) => `Des lignes du fichier « ${g[1]} » contiennent des valeurs illisibles. ${REEXPORT} Si le problème revient, contactez le support.`,
  },
  {
    test: /Timed out|stopped while this load was running/i,
    say: () => 'Le traitement de vos données a été interrompu. Notre équipe a été prévenue et le relancera.',
  },
];

const GENERAL = 'Un problème technique est survenu pendant le traitement de vos données. Notre équipe a été prévenue et reviendra vers vous.';

/** The client's version of a refusal or failure reason (never the technical text). */
function clientReason(raw) {
  if (!raw) return GENERAL;
  const message = String(raw).replace(/^\s*\[[\w-]+\]\s*/, '').trim();
  for (const rule of RULES) {
    const g = rule.test.exec(message);
    if (g) return rule.say(message, g);
  }
  return GENERAL;
}

/** Event types whose message is a technical reason. */
const REASON_EVENTS = new Set(['ZIP_INVALID', 'ETL_FAILED']);

/**
 * A request as a client may see it: every technical reason translated (clientReason),
 * processing logs and failure details left out. An admin gets the request unchanged.
 */
function forClient(serialized) {
  if (!serialized) return serialized;
  const out = { ...serialized };
  if (Array.isArray(out.uploads)) {
    out.uploads = out.uploads.map((u) => {
      const upload = { ...u };
      if (upload.errorMessage) upload.errorMessage = clientReason(upload.errorMessage);
      if (Array.isArray(upload.files)) {
        upload.files = upload.files.map((f) => (f && f.errorMessage ? { ...f, errorMessage: clientReason(f.errorMessage) } : f));
      }
      if (upload.processingJob) {
        const { logs, result, lockedBy, ...job } = upload.processingJob;
        upload.processingJob = { ...job, errorMessage: job.errorMessage ? clientReason(job.errorMessage) : job.errorMessage };
      }
      return upload;
    });
  }
  if (Array.isArray(out.events)) {
    out.events = out.events.map((e) => {
      if (!e || !REASON_EVENTS.has(e.type)) return e;
      const { reason, unresolvedErrors, ...metadata } = (e.metadata && typeof e.metadata === 'object') ? e.metadata : {};
      return { ...e, message: clientReason(e.message || reason), metadata };
    });
  }
  return out;
}

module.exports = { clientReason, forClient, GENERAL };
