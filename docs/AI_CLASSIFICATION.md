# SafeVoice AI — Incident Classification

This document describes the prototype implementation of the incident-type and severity classification workflow.

## SRS traceability

- **FR-09 — Incident Classification:** the report text is sent to an NLP/LLM classification service and a predicted category is stored with the report.
- **FR-10 — Severity Classification:** the system stores and displays an AI-generated severity estimate, clearly labelled as advisory.
- **FR-11 — Classification Review and Uncertainty:** low-confidence, elevated, critical, unassessed, duplicate, abuse-flagged, or unclassified reports are queued for an authorized reviewer. The AI does not declare that an assault occurred.
- **FR-12 — Duplicate and Abuse Moderation:** exact repeat descriptions from the same account within 30 days are flagged; basic spam patterns are flagged; report creation is limited to 12 submissions per 15 minutes per IP address; administrators can review flags.
- **FR-13 — Report History and Status:** users can view only reports linked to their own account and see the prediction and moderation status.
- **NFR-03 — Performance:** the API shows loading and failure states. Model cold-start and external network delays are outside the ordinary API response target.
- **NFR-09 — AI Quality and Transparency:** the included evaluation script calculates precision, recall, confusion matrices, and macro-F1. The SRS's 80%+ macro-F1 is a target, not a measured result of this implementation.
- **DR-02 / DR-07:** report records store prediction, review, status, and moderation fields; the evaluation input requires annotation-source and dataset-version metadata.

## Workflow

1. A signed-in user writes a report in Bangla, English, or mixed Bangla-English.
2. The user reviews any browser voice-to-text transcript. The transcript is editable. Browser speech recognition may be processed by the browser/device provider; SafeVoice does not upload or store the audio recording itself.
3. The user can provide an optional category hint, approximate date, generalized area, optional map cell, anonymous-report preference, and evidence file.
4. The user explicitly consents to sending the report description to Google Gemini for classification.
5. The backend validates the report and calls Gemini using the configured server-side API key.
6. Gemini returns structured JSON containing predicted incident category, predicted severity, model-reported confidence band, explanation, and review recommendation.
7. The backend validates every output against the allowed taxonomy. Unsupported output is rejected rather than stored as a valid prediction.
8. The backend checks for an exact recent duplicate from the same account and a small set of obvious spam patterns.
9. The report and its AI/moderation metadata are stored together. If Gemini is unavailable, the report is still saved with an unavailable classification state and marked for manual review.
10. The user sees the advisory result. Authorized administrators/reviewers can approve, correct, send for further review, or reject the report. Each action is recorded in the existing administrative review and audit tables.

## Prototype classification labels

### Incident categories

- Harassment
- Street harassment
- Verbal harassment
- Unsafe transport
- Stalking
- Online harassment
- Physical threat
- Other safety concern

The category hint supplied by the user is not treated as ground truth. The AI prediction is stored separately.

### Severity levels

- **Low**
- **Moderate**
- **Elevated**
- **Critical**
- **Unassessed**

The SRS requires a severity estimate but does not prescribe an enumerated scale. These labels are the prototype's operational scale; the project report's example uses “Elevated”. “Unassessed” is used when the text does not provide enough information.

## Gemini configuration

Set these on the backend host (Render Environment) or in the server's local environment:

- `GEMINI_API_KEY` — required; keep it server-side and never use a `VITE_` prefix.
- `GEMINI_MODEL` — the model already used by the application; classification uses it when no override is set.
- `GEMINI_CLASSIFICATION_MODEL` — optional model override for classification.
- `GEMINI_FALLBACK_MODEL` — optional fallback model for selected provider errors.

No new frontend API key is introduced. The browser calls the SafeVoice backend; only the backend contacts Gemini.

## API additions

- `POST /api/reports` — saves the report and attempts AI classification.
- `GET /api/reports/mine` — returns the signed-in user's reports and classification metadata.
- `GET /api/reports/:reportId` — returns one report only when it belongs to the signed-in user.
- `GET /api/admin/ai-reviews` — role-protected queue and summary counts.
- `PATCH /api/admin/ai-reviews/:reportId` — role-protected moderation decision.

Admin decisions supported: approve, correct, send to review, and reject. Correction and rejection require a short review note. These actions update report status, add an `admin_reviews` record, write an administrative audit event, and notify the report owner where an account owner exists.

## Data and privacy notes

- The report text is sent to Google Gemini only after the user checks the AI-processing consent notice.
- The API key is never returned to the browser.
- Anonymous mode hides the account name from the reviewer response; the server retains the account ownership link for private history and notification delivery.
- The map picker stores the existing generalized grid cell, not a precise GPS coordinate.
- Attachments remain in the existing private upload flow.
- Exact duplicate detection is limited to the same account and a 30-day window. It is a review flag, not proof of abuse.
- Confidence is a model-reported band (low/medium/high), **not a calibrated probability or validated accuracy score**.
- AI predictions and severity estimates are advisory only. They are not verified findings, legal conclusions, or proof that an incident occurred.
- Retention periods, real-world privacy/legal review, and production-scale model validation remain project decisions before real deployment.

## Evaluation (NFR-09)

Prepare a UTF-8 JSONL file with one JSON object per de-identified or appropriately synthetic labelled example. Each row must contain:

```json
{
  "text": "A de-identified incident description in Bangla, English, or mixed language.",
  "language": "mixed",
  "expectedCategory": "Stalking",
  "expectedSeverity": "Elevated",
  "annotationSource": "reviewed-project-labels-v1",
  "datasetVersion": "safevoice-eval-2026-01",
  "isSynthetic": true
}
```

Run:

```bash
npm run evaluate:classifier -- path/to/deidentified-labelled-reports.jsonl
```

The script reports category and severity precision, recall, confusion matrices, accuracy, and macro-F1. Do not claim the 80%+ target has been achieved until a suitable labelled evaluation set has actually been run and reviewed. Synthetic examples must be identified as synthetic and must not be presented as verified real incidents.

## Tests

Run the normal checks:

```bash
npm run build
npm test
```
