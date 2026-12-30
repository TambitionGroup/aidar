# Aidar UX Research Notes

| Field | Value |
| --- | --- |
| Document | Aidar UX Research Notes |
| Date | 2026-12-30 |
| Status | Working notes for the UX Specification V1.0 RC1. Not a requirement source. |
| Purpose | Record the platform facts that the UX design relies on, where each was read, what was read word for word and what must still be tested on a device |
| Scope | iPhone web app behaviour, the Scriptable widget, accessibility criteria, Apple interface guidance. Service limits of Cloudflare, Neon and the connectors belong to the architecture track. |

## 00 / How to read these notes

Every source was read on 2026-12-30 through a page-reading tool. The tool returns part of a page word for word and part as its own summary. Each note says which is which.

| Mark | Meaning |
| --- | --- |
| Quoted | The words were returned word for word by the page reader |
| Summary | The page reader described the content. The exact words were not seen. Check the source before the statement is used in an acceptance case. |
| Inference | A conclusion of the design track. It is not a statement of the source. |
| Device test | Cannot be settled from documents. It needs the Owner's iPhone or iPad. |

No source in these notes is a blog of a third party, a forum or a video. Search results of that kind were seen and not used.

## R1 / WebKit: install, push and badge

| Source | Publisher and date | Address |
| --- | --- | --- |
| WebKit Features in Safari 26.0 | WebKit blog, 15 September 2025 | https://webkit.org/blog/17333/webkit-features-in-safari-26-0/ |
| Web Push for Web Apps on iOS and iPadOS | WebKit blog, 16 February 2023 | https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ |
| Badging for Home Screen Web Apps | WebKit blog, 25 April 2023 | https://webkit.org/blog/14112/badging-for-home-screen-web-apps/ |

| Finding | Kind | Used in |
| --- | --- | --- |
| "By default, every website added to the Home Screen opens as a web app." | Quoted | Specification 13, first row |
| "there are now zero requirements for "installability" in Safari." | Quoted | Specification 13, first row |
| Web Push works on iOS and iPadOS 16.4 and later, only for a web app that was added to the Home Screen | Summary | Specification 13 |
| A permission request for notifications must follow a direct action of the person, such as a tap | Summary | Specification 13: notifications are off until the person turns them on by a tap inside the installed app |
| "the badge will only appear if the user has granted notifications permission." | Quoted | Specification 13 and rule N7: the app badge shows the union count and only when notifications are permitted |
| Aidar still ships a web app manifest for its name, icon, colours and start address, although Safari no longer requires one to open as a web app | Inference | A note for the build. Not a rule of the Specification. |
| The person installs Aidar from the Share menu of Safari with Add to Home Screen. Aidar cannot install itself. | Inference from the three sources | Specification 13, first row |

Limits of this reading:

- About 45 percent of the Safari 26.0 article was returned as a summary. Only the two quoted sentences were seen word for word.
- No WebKit release note later than Safari 26.0 was read. Read the current notes again before notifications are built.
- Storage limits and eviction rules for an installed web app were not read. The design keeps no data only on the device, so it does not depend on them.

Device test: install from Safari on the Owner's iPhone and iPad, turn notifications on by a tap, receive one notification with a neutral text, confirm the badge number and that it clears.

## R2 / Scriptable widget

| Source | Publisher | Address |
| --- | --- | --- |
| ListWidget | Scriptable documentation | https://docs.scriptable.app/listwidget |
| WidgetStack | Scriptable documentation | https://docs.scriptable.app/widgetstack |
| config | Scriptable documentation | https://docs.scriptable.app/config |
| Keychain | Scriptable documentation | https://docs.scriptable.app/keychain |

The pages show no publication date.

| Finding | Kind | Used in |
| --- | --- | --- |
| "the rate at which the widget refreshes is largely determined by the operating system." | Quoted | Specification 12: the widget text says it updates when iOS allows |
| For `refreshAfterDate`: "It is not guaranteed that the widget will refresh at exactly the specified date." | Quoted | Specification 12: no promise of a refresh at a time. The as-of time is always printed. |
| "Small widgets can only have a single tap target, which is specified by the url on the widget." | Quoted | Specification 12: the small widget opens Today and nothing else |
| For the address of a stack: "This is only supported in medium and large widgets." | Quoted | Specification 12: the medium and large widgets may open a counter's list |
| Keychain: "Values are securely stored in an encrypted database." | Quoted | Specification 12: the widget credential is kept in the Keychain of Scriptable, never in the script text |
| Because sharing between scripts is not documented, the credential opens the granted counts only and can be ended at once from Settings | Inference, with BRD WID-02 | Specification 12 |
| A widget older than its as-of time by more than the stale limit shows the words for stale and never a fresh-looking number | Inference, with BRD WID-04 and NUM-02 | Specification 12 |

Limits of this reading:

- Whether two scripts of the same person can read one Keychain value is not documented on the page. Treat it as unknown.
- The pages do not state how often iOS refreshes a widget. No number is used in the design.

Device test: pair the widget, read the first payload, remove the grant in Aidar and record what the widget shows afterwards and for how long, leave the phone locked overnight and record the real refresh times.

## R3 / Accessibility criteria

| Source | Publisher and date | Address |
| --- | --- | --- |
| Web Content Accessibility Guidelines (WCAG) 2.2 | W3C Recommendation, 12 December 2024 | https://www.w3.org/TR/WCAG22/ |

Target of the design: level AA. One level AAA criterion is applied by choice.

| Criterion | Level | How the design reads it | Kind |
| --- | --- | --- | --- |
| 1.3.4 Orientation | AA | No screen is locked to portrait | Summary |
| 1.4.1 Use of Color | A | Every state has a word and a shape as well as a colour | Summary |
| 1.4.3 Contrast (Minimum) | AA | Text 4.5:1. Large text 3:1. | Summary |
| 1.4.4 Resize Text | AA | Text can grow to 200 percent without loss of content | Summary |
| 1.4.10 Reflow | AA | No two-way scrolling at a width of 320 CSS pixels. A data table may scroll sideways inside its own frame. | Summary |
| 1.4.11 Non-text Contrast | AA | Control borders, focus marks and the parts of a chart needed to read it reach 3:1 | Summary |
| 1.4.12 Text Spacing | AA | No fixed heights on text containers | Summary |
| 2.4.11 Focus Not Obscured (Minimum) | AA | The tab bar and a sheet never cover the focused control completely | Summary |
| 2.5.7 Dragging Movements | AA | Every drag has a tap alternative. Card order is changed with Move up and Move down. | Summary |
| 2.5.8 Target Size (Minimum) | AA | The criterion asks for 24 by 24 CSS pixels. The design uses 44 by 44. | Summary |
| 3.1.2 Language of Parts | AA | Chinese text inside an English screen carries its language mark, and the reverse | Summary |
| 2.3.3 Animation from Interactions | AAA | Motion stops when the person asks the system to reduce motion | Summary |

Limits of this reading:

- The page reader returned the Recommendation word for word only up to criterion 1.2.5. Every row above is a summary. The numbers 4.5:1, 3:1, 200 percent, 320 CSS pixels and 24 by 24 CSS pixels must be checked against the Recommendation before they enter an acceptance case.
- The contrast figures in the Specification section 07 were computed from the mockup tokens with the relative-luminance formula. They are a builder's calculation, not a conformance statement.

Device test: VoiceOver on iPhone through the first viewport of Today and one count to its evidence, text at 200 percent, landscape, Reduce Motion, Increase Contrast.

## R4 / Apple Human Interface Guidelines

| Source | Publisher | Address |
| --- | --- | --- |
| Tab bars | Apple Human Interface Guidelines | https://developer.apple.com/design/human-interface-guidelines/tab-bars |
| Widgets | Apple Human Interface Guidelines | https://developer.apple.com/design/human-interface-guidelines/widgets |
| Accessibility | Apple Human Interface Guidelines | https://developer.apple.com/design/human-interface-guidelines/accessibility |

The guidelines are written for native apps. Aidar is a web app, so they are applied as guidance by analogy. That choice is an inference of the design track.

| Finding | Kind | Used in |
| --- | --- | --- |
| "Use a tab bar to support navigation, not to provide actions." | Quoted | Specification 02: no Add or Capture button in the tab bar |
| "Avoid overflow tabs" | Quoted | Specification 02, alternative B rejected: no More tab |
| "aim for a default list of five or fewer." | Quoted | Specification 02: five tabs |
| "Don't disable or hide tab bar buttons, even when their content is unavailable." | Quoted | Rule N4 |
| "If a section is empty, explain why its content is unavailable." | Quoted | Rule N4 and Specification 06 |
| "Reserve badges for critical information" | Quoted | Rule N7: one badge, on Today, for the union count |
| Controls of 44 by 44 points by default and never under 28 by 28 | Summary | Specification 10: 44 by 44 everywhere |
| Text of 17 points by default and never under 11 | Summary | Specification 07: body 15 to 17, nothing under 12 |
| "consider displaying text that describes when the data was last updated" | Quoted | Specification 12: the as-of time is on every widget size |

Limits of this reading:

- The table of widget sizes per device was returned as a summary only. The sizes drawn in the mockup are illustrative and are not taken from it.
- The current system appearance of iOS was not designed for. The web app draws its own header and tab bar.

## 05 / Open device tests in one list

| Test | Device | Decides |
| --- | --- | --- |
| Install from Safari, open from the Home Screen | iPhone, iPad | First-use guidance |
| Notifications on by a tap, one neutral notification, badge number and clearing | iPhone | Specification 13 |
| Widget pairing, refresh times over one day, removal of the grant | iPhone with Scriptable | Specification 12 |
| VoiceOver, 200 percent text, landscape, Reduce Motion, Increase Contrast | iPhone, iPad | Specification 10 |
| Safe areas, the home indicator and the keyboard over the tab bar | iPhone | Specification 02 and 03 |

All five are NOT_RUN. They need the Owner's devices and belong to the test stage.
