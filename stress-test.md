# Stress test: accessibility research for travel booking

**Evidence cut-off:** 28 November 2026
**Scope:** bounded public-source scan for UK/EU and US/global signals; not a systematic market review, legal opinion, accessibility audit, or validation of a product. Sources were retrieved on the date above.
**Starting concept:** use eye tracking and computer vision to help people interact with technology, identify friction in commerce and hospitality booking/checkout, and connect support to Zendesk; initial examples include flight check-in and rail tickets/cancellations ([IDEAS.md](IDEAS.md), [ARCHITECTURE.md](ARCHITECTURE.md)).

## Readout

The broad live platform idea is not yet supported as a product thesis. Public evidence supports adjacent needs: travel booking accessibility is imperfect; operators already use research panels and journey analytics; and support and replay products can connect to Zendesk. It does not show that gaze detection identifies confusion reliably, that gaze adds value over accessible participant research and standard analytics, or that travel operators will pay for this proposed product.

The most defensible next move is a **narrow, paid accessibility research service** for one airline or rail booking, check-in, or cancellation journey. Start with participant observation and established accessibility methods; treat gaze and AI as optional capabilities to test, not prerequisites. Seek a named buyer and fixed-price evaluation before building an integration. This is a testable path recommendation, not evidence of product-market fit.

| Route | Current case | Main gap | Assessment now |
|---|---|---|---|
| Paid research service for one travel journey | Regulators have commissioned airline and rail website reviews; a rail operator procurement Q&A describes customer panels and UserTesting.com as existing approaches. | No evidence that this buyer will purchase this service, at what price, or on what cycle. | Best first test; low commitment and close to known workflow. |
| Component or partner integration with research/support platform | Fullstory and Be My Eyes show adjacent Zendesk workflows; RealEye offers webcam eye-tracking for website studies. | No evidence that a platform partner wants this capability or that gaze improves their customer outcome. | Explore after evidence from a paid journey study. |
| Broad SaaS for live gaze detection, AI intervention, and Zendesk | The initial concept links these capabilities. | No validated technical performance, consent model, integration demand, buyer, or differentiated outcome. | Defer; too many unproven dependencies. |

## Claim-to-evidence chain

**Research/product claim.** The project proposes computer vision and eye tracking, potentially with speech input/output, to improve interaction and identify friction in booking workflows. The repository notes possible React/Vite/Tailwind implementation and legacy provider cloud compute for computer vision, but gives no tested prototype, performance results, or dataset. Treat this as a product hypothesis, not a validated research asset or deployable system.

**Workflow pain.** The UK Civil Aviation Authority's 2023 review of 11 large airline websites reported booking accessibility problems and inconsistent ongoing user research. The Office of Rail and Road commissioned a review of 24 rail operator websites in 2022. These sources establish that accessibility review is a real issue; they do not establish the current severity for a specific operator or prove that gaze is an effective remedy. W3C also cautions that automated tools alone cannot determine accessibility.

**Current workaround.** A LNER procurement Q&A reports customer panels, UserTesting.com, and supplier-led research. Contentsquare's customer story describes journey analytics at easyJet Holidays. These are signals of adjacent activity, not a complete competitor map or proof of a new budget. Be My Eyes and Fullstory list Zendesk-linked workflows, while RealEye offers webcam-based eye-tracking studies.

**Buyer and budget.** Plausible users/operators are accessibility specialists, UX researchers, and digital product teams working on booking or post-booking journeys. A plausible champion is an accessibility or customer-experience lead. The economic buyer and budget owner could sit in digital product, customer experience, accessibility, or research procurement; this is a hypothesis to verify with actual purchasing authority. Participants with disabilities are beneficiaries and research experts, not assumed buyers. Security, privacy, legal, procurement, and accessibility teams may gate deployment. The procurement Q&A is evidence that research services are procured in this ecosystem, not evidence of willingness to pay for this offer.

**Why now.** The European Accessibility Act applies to e-commerce and certain transport service elements from 28 June 2025, subject to scope, exceptions, and national implementation. It does not require gaze tracking. Regulatory relevance may motivate review, but should not be presented as a mandate for this product or as proof of a specific buyer budget.

**Weak link.** The most fragile link is the leap from “accessibility issues and existing research workflows exist” to “gaze plus AI reveals additional actionable barriers at lower cost and a travel operator will pay for it.” None of the cited sources closes that link.

## Stakeholder and buying hypotheses

| Role | Likely person or group | What must be learned |
|---|---|---|
| Beneficiary / participant | Travelers with varied access needs, recruited around the specific journey | Which barriers matter, which research methods are acceptable, and whether the proposed setup creates burden or exclusion. |
| Operator | UX/accessibility researcher or product team | Whether findings fit existing research practice and can be acted on. |
| Champion | Accessibility, digital inclusion, customer-experience, or research lead | Whether the issue has an active internal owner and a decision date. |
| Economic buyer / budget owner | Unknown; likely within digital product, customer experience, or research procurement | Who can approve a fixed-price evaluation and from which budget. Verify by asking about a recent comparable purchase. |
| Gatekeepers | Privacy, security, legal, procurement, accessibility, and possibly worker/union representatives if staff are observed | Data minimization, consent, retention, access, hosting, security review, and procurement lead time. |

Do not assume that blind or low-vision travelers can or want to use eye control. Needs vary, and assistive input is a personal choice. Apple's gaze-based assistive input is an accessibility feature for compatible devices and does not establish suitability for airline or rail booking. Gaze direction alone does not prove confusion, intent, or inability. Validate with participants and use it only as contextual research evidence alongside task outcomes and participant explanations.

## Evidence ledger

Confidence refers to the narrow statement in the “Supported claim” column, not to market size or product viability.

| Claim | Evidence type and source | Confidence | Missing proof / decision use |
|---|---|---|---|
| Airline booking accessibility issues have been documented in a regulator-commissioned review. | UK CAA announcement of its 2023 review. | Medium-high for the review's reported scope and findings. | The review is not a current audit of every operator or proof of this product's value. Use it to justify discovery, not sales claims. |
| Rail website accessibility has been reviewed across multiple operators. | ORR-commissioned 2022 PDF review of 24 operator sites. | Medium-high for the commissioned review and scope. | Date and specific operator findings need checking before any account-specific claim. |
| Research panels and UserTesting.com are existing research approaches in at least one rail procurement context. | LNER procurement Q&A. | Medium for the reported procurement context. | No price, recurring spend, contract award, or willingness to buy this proposed service is established. |
| Travel/support and replay products can integrate with Zendesk. | Be My Eyes and Fullstory Zendesk Marketplace listings. | High for the listed integrations and described workflows. | Neither listing demonstrates gaze detection or demand for gaze-based friction analysis. |
| Webcam eye tracking is available for website studies. | RealEye product feature page. | Medium-high for vendor-described capability. | Vendor claims do not prove accuracy, comparative value, accessibility suitability, or deployment acceptance. |
| Journey analytics are used by a travel-sector company. | Contentsquare customer story about easyJet Holidays. | Medium for the vendor-reported case. | One vendor case does not establish market prevalence or a purchase case for this offer. |
| EAA scope includes e-commerce and specified transport service elements, with application from 28 June 2025. | EU Directive 2019/882. | High for the directive text. | National application, exceptions, and case-specific legal scope require qualified review. No gaze requirement follows. |
| Gaze data is not automatically special-category biometric data under UK GDPR; biometric identification and health inferences can trigger special-category treatment. | UK ICO guidance. | High for the cited guidance's distinction. | Actual classification depends on purpose and processing. Obtain privacy counsel; define purpose, lawful basis, consent where relevant, minimization, retention, access, and deletion before collecting data. |
| Automated tools alone cannot determine accessibility. | W3C WAI evaluation guidance. | High for the stated guidance. | This supports a human-participant research approach, not a claim that any particular service meets accessibility standards. |
| Two cited patent records are prior-art signals around gaze and web interaction. | US10990996B1 (Intuit; priority 2017; granted 2021); US12353616B2 and EP3861424B1 (Lumen Research; one family, priority 2018; granted 2025 and 2023). | Medium for the public records and summarized claim themes. | Limited search only. Status, ownership chain, UK validation, claim construction, and freedom to operate were not verified. The Lumen US and EP grants are one family, not independent inventions. No infringement, enforceability, or FTO conclusion. |
| A narrow paid service is the best next commercial test. | Inference from the above evidence and the absence of product/buyer validation. | Low-medium. | Test against paid demand, workflow fit, comparative value, and delivery cost before committing to product build. |

## Privacy, access, and technical risk

- Eye images or derived gaze traces may become sensitive when used to identify a person or infer health/access needs. Do not make blanket claims that all gaze data is or is not biometric or special-category data. Classify the actual processing with privacy counsel and the relevant regulator guidance.
- A live monitoring or support intervention increases consent, reliability, latency, and accountability requirements. Start with opt-in research in a safe staging environment; do not intervene in a live booking or payment flow during discovery.
- Webcam tracking may fail with device placement, lighting, glasses, motor differences, fatigue, or browser constraints. A participant must be able to decline tracking and still take part in useful research.
- Computer vision or LLM interpretation can mislabel pauses, rereading, or gaze patterns as confusion. Keep a human researcher in the loop and validate every proposed barrier with observation, task outcome, and participant account.
- Do not imply that the system itself makes a journey accessible or certifies compliance. Automated evaluation is incomplete; participant research and expert accessibility review remain necessary.
- Minimize collection. Prefer task-level annotations and derived findings over storing raw video. Before any study, specify purpose, consent, access, retention/deletion, hosting, subprocessors, security controls, and incident handling.

## Cheapest decisive validation: 2–4 weeks

**Question:** Will a travel operator pay for a focused accessibility review, and does optional gaze/AI produce enough additional verified insight to justify its burden and cost?

1. **Buyer discovery (weeks 1–2):** interview about 10 people across airline/rail digital product, accessibility, UX research, and procurement. Ask each for a recent accessibility or journey-research purchase, the workflow, actual budget owner, procurement route, costs or time spent, and what triggered the work. Do not count compliments, survey intent, or hypothetical interest as buying evidence.
2. **Participant-centered research (weeks 2–3):** recruit and compensate participants with access needs relevant to one selected booking, check-in, or cancellation journey. Co-design tasks and accommodations. Offer a non-gaze participation route and clear opt-out. Use a staging copy or safe test journey.
3. **Paired method comparison (weeks 2–4):** have independent researchers review the same journey using (A) participant observation plus standard analytics and (B) those methods plus optional gaze/AI summaries. Deduplicate findings, then have an independent accessibility adjudicator who is blinded to the study arm assess whether each is real, actionable, and relevant; method reviewers cannot be blinded to whether gaze was used.
4. **Pre-agreed learning threshold:** treat “at least 20% more independently verified, actionable, non-duplicate barriers per researcher-hour” as a hypothesis for this small feasibility test, not a validated industry benchmark. Also record task completion, severity, participant burden, opt-outs, calibration failures, false positives, review time, and total delivery cost. A result below the threshold, or no meaningful gain, is evidence to remove gaze/AI from the wedge.
5. **Commercial gate:** offer a fixed-price evaluation only with a named buyer, operating owner, defined journey and success measure, safe access, agreed data handling, budget source, and a dated decision about purchase or next step. A free pilot without these terms is not evidence of willingness to pay.

This small study can test feasibility and buying behavior; it cannot establish statistical generality, regulatory compliance, or product-market fit. Record disconfirming evidence as carefully as positive signals.

## Decision rules

- **Continue the service wedge** if at least one qualified buyer funds a defined evaluation, participants can take part safely and voluntarily, and the work produces actionable findings at a delivery cost compatible with the price.
- **Pivot to conventional accessibility research** if a buyer pays but gaze/AI adds little value, creates burden, or costs more than the insight it provides.
- **Explore a platform partnership** only after repeatable paid work shows a clear integration need and a platform partner identifies an owner and commercial route.
- **Defer or stop** if discovery repeatedly finds no identifiable budget owner, no paid commitment after a concrete offer, unacceptable data/procurement barriers, or no added value over existing methods.

The product should be allowed to conclude that tracking or AI adds no value. No TAM estimate is included because it would not resolve the immediate buyer and value uncertainty.

## Source log

Exact search queries recorded for this bounded scan (retrieved 28 November 2026):

- `webcam eye tracking website ecommerce usability testing pricing`
- `Fullstory Zendesk integration session replay`
- `Be My Eyes Zendesk travel booking accessibility`
- `Contentsquare easyJet customer journey`
- `iPhone eye tracking accessibility`
- `eye tracking website frustration user experience`
- `gaze web page assistance`
- `eye tracking application conversion`
- `gaze DOM webpage patent`

| Source | What it supports | Retrieved |
|---|---|---|
| [UK Civil Aviation Authority: report highlights accessibility issues with airline websites](https://www.caa.co.uk/newsroom/news/new-report-highlights-accessibility-issues-with-airline-websites/) | Review of 11 largest airline sites; reported booking accessibility issues and inconsistent ongoing user research. | 2026-11-28 |
| [Office of Rail and Road: TOC website accessibility review (PDF)](https://www.orr.gov.uk/sites/default/files/2022-07/toc-website-accessibility-review-july-2022.pdf) | ORR-commissioned accessibility review of 24 train operator websites. | 2026-11-28 |
| [LNER procurement opportunity Q&A](https://production-contractawardservice-ui.crowncommercial.gov.uk/digital-outcomes/opportunities/opportunity-details/project/22684) | Customer panel, UserTesting.com, and supplier-led research cited as existing approaches. | 2026-11-28 |
| [Be My Eyes on Zendesk Marketplace](https://www.zendesk.com/marketplace/apps/support/940828/be-my-eyes/) | Live visual human support, including listed website purchasing/accessibility/travel-booking use cases, creating a Zendesk ticket. | 2026-11-28 |
| [Emirates accessibility hub: Be My Eyes](https://www.emirates.com/us/english/help/accessibility-hub/tools-and-resources/?section=be+my+eyes) | An airline offers this kind of human visual assistance for planning and booking flights. | 2026-11-28 |
| [Be My Eyes Service AI](https://www.bemyeyes.com/business/bme-service-ai/) | Image interpretation, question answering, and potential human handoff. | 2026-11-28 |
| [Fullstory on Zendesk Marketplace](https://www.zendesk.com/sg/marketplace/apps/support/37041/fullstory/) | Session replay and optional AI summaries of goals, errors, and frustration in a Zendesk workflow. | 2026-11-28 |
| [RealEye: testing websites with eye tracking](https://www.realeye.io/features/testing-websites-with-eye-tracking) | Vendor-described webcam eye tracking for website studies. | 2026-11-28 |
| [Contentsquare: easyJet Holidays customer story](https://contentsquare.com/customers/easyjet/) | Vendor-reported use of journey analytics by easyJet Holidays. | 2026-11-28 |
| [Apple: use eye tracking on iPhone](https://support.apple.com/en-asia/guide/iphone/iph66057d0f6/27/ios/27) | Availability of gaze-based assistive input on supported Apple devices. | 2026-11-28 |
| [UK ICO: what is special-category data?](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/lawful-basis/special-category-data/what-is-special-category-data/) | Biometric data used for unique identification and data revealing/inferencing health can trigger special-category treatment; classification depends on context. | 2026-11-28 |
| [EU Directive 2019/882](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32019L0882) | European Accessibility Act scope and application, including e-commerce and specified transport service elements. | 2026-11-28 |
| [W3C WAI: evaluating web accessibility](https://www.w3.org/WAI/test-evaluate/) | Automated tools alone cannot determine accessibility. | 2026-11-28 |
| [US10990996B1](https://patents.google.com/patent/US10990996B1/en) | Intuit patent signal, priority 2017, grant 2021; claim theme includes abandonment prediction/intervention and eye-tracking inputs. | 2026-11-28 |
| [US12353616B2](https://patents.google.com/patent/US12353616B2/en) and [EP3861424B1](https://patents.google.com/patent/EP3861424B1/en) | One Lumen Research family, priority 2018; gaze linked to website DOM, with jurisdiction-specific claim language. | 2026-11-28 |

## Coverage limits

This is a quick, bounded scan of public sources, not exhaustive discovery across vendors, procurement portals, patent families, or jurisdictions. Private pricing, buying cycles, contract values, internal budgets, and customer outcomes are mostly opaque in the sources reviewed. Patent records are directional prior-art signals only. No direct buyer interviews, participant study, prototype evaluation, legal review, FTO analysis, or willingness-to-pay test has yet been completed. Those gaps are the reason for the proposed validation sprint.
