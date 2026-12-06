# Reminder review

The 19 entries in [reminders.json](../src/content/reminders.json) are ready for the project author’s source and wording review. Each entry contains the Arabic passage, an English rendering from that passage, a numbered reference, source link, and any notes about excerpts or recitation counts. The English is Miqat's rendering. The Arabic excerpt follows the linked wording with standardized spelling and punctuation where needed.

## Grading and timing decisions

- The Quran entry is labeled **Quran verse**. Reports from Sahih al-Bukhari and Sahih Muslim are labeled **Sahih**. Reports with a named grader display that name on the card.
- The Friday Surat al-Kahf and post-prayer Ayat al-Kursi entries use the versions explicitly graded Sahih by Al-Albani. Check the quoted wording and the attributions before release. The record for Ayat al-Kursi lists related reports with edition-dependent numbering, so the dataset cites the Al-Tabarani wording (7532). [Surat al-Kahf grading and source passages](https://dorar.net/h/xEr7mhnH?osoul=1) · [Ayat al-Kursi grading and source references](https://dorar.net/h/IMDFWji0)
- The Friday supplication card uses the display window from local Fajr to sunset. The source describes the time of acceptance and gives no clock time. [Sahih al-Bukhari 935](https://sunnah.com/bukhari:935)
- Post-prayer prompts start five minutes after the scheduled iqamah, or five minutes after the prayer start when no iqamah is configured, and stay eligible up to 28 minutes within the window. Morning remembrance runs from Fajr to sunrise, and evening remembrance from Asr to Maghrib. These are Miqat's display cues. Night reminders follow the calculated sunset and Fajr, even when sunset rollover is turned off for the displayed Hijri date.
- The Iftar card uses the time calculated for a Ramadan fasting day and expires at Isha. The Suhoor cue starts 45 minutes before Fajr. [Sahih al-Bukhari 1957](https://sunnah.com/bukhari:1957) · [Sahih al-Bukhari 1923](https://sunnah.com/bukhari:1923)

## TODO before including additional entries

- **After Fajr reward.** Verify the specific pilgrimage-equivalent reward narration and its accepted grading. The Darussalam edition marks the linked report Daʿif. The dataset uses Muslim’s independently sourced report of sitting after Fajr. [Jamiʿ at-Tirmidhi 586](https://sunnah.com/tirmidhi:586) · [Sahih Muslim 670b](https://sunnah.com/muslim:670b)
- **Iftar supplication.** Review the breaking-fast supplication graded Hasan by Al-Albani for possible inclusion. The current collection uses a Sahih entry about breaking the fast promptly. [Sunan Abi Dawud 2357](https://sunnah.com/abudawud:2357)
