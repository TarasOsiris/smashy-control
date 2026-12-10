/** ISO 3166 three-letter codes followed by their two-letter codes ("UKRUA" is Ukraine), from Java's ISO table. */
const ALPHA3 = "ANDADAREAEAFGAFATGAGAIAAIALBALARMAMAGOAOATAAQARGARASMASAUTATAUSAUABWAWALAAXAZEAZBIHBABRBBBBGDBDBELBEBFABFBGRBGBHRBHBDIBIBENBJBLMBLBMUBMBRNBNBOLBOBESBQBRABRBHSBSBTNBTBVTBVBWABWBLRBYBLZBZCANCACCKCCCODCDCAFCFCOGCGCHECHCIVCICOKCKCHLCLCMRCMCHNCNCOLCOCRICRCUBCUCPVCVCUWCWCXRCXCYPCYCZECZDEUDEDJIDJDNKDKDMADMDOMDODZADZECUECESTEEEGYEGESHEHERIERESPESETHETFINFIFJIFJFLKFKFSMFMFROFOFRAFRGABGAGBRGBGRDGDGEOGEGUFGFGGYGGGHAGHGIBGIGRLGLGMBGMGINGNGLPGPGNQGQGRCGRSGSGSGTMGTGUMGUGNBGWGUYGYHKGHKHMDHMHNDHNHRVHRHTIHTHUNHUIDNIDIRLIEISRILIMNIMINDINIOTIOIRQIQIRNIRISLISITAITJEYJEJAMJMJORJOJPNJPKENKEKGZKGKHMKHKIRKICOMKMKNAKNPRKKPKORKRKWTKWCYMKYKAZKZLAOLALBNLBLCALCLIELILKALKLBRLRLSOLSLTULTLUXLULVALVLBYLYMARMAMCOMCMDAMDMNEMEMAFMFMDGMGMHLMHMKDMKMLIMLMMRMMMNGMNMACMOMNPMPMTQMQMRTMRMSRMSMLTMTMUSMUMDVMVMWIMWMEXMXMYSMYMOZMZNAMNANCLNCNERNENFKNFNGANGNICNINLDNLNORNONPLNPNRUNRNIUNUNZLNZOMNOMPANPAPERPEPYFPFPNGPGPHLPHPAKPKPOLPLSPMPMPCNPNPRIPRPSEPSPRTPTPLWPWPRYPYQATQAREUREROUROSRBRSRUSRURWARWSAUSASLBSBSYCSCSDNSDSWESESGPSGSHNSHSVNSISJMSJSVKSKSLESLSMRSMSENSNSOMSOSURSRSSDSSSTPSTSLVSVSXMSXSYRSYSWZSZTCATCTCDTDATFTFTGOTGTHATHTJKTJTKLTKTLSTLTKMTMTUNTNTONTOTURTRTTOTTTUVTVTWNTWTZATZUKRUAUGAUGUMIUMUSAUSURYUYUZBUZVATVAVCTVCVENVEVGBVGVIRVIVNMVNVUTVUWLFWFWSMWSYEMYEMYTYTZAFZAZMBZMZWEZWXKSXK"
const byAlpha3 = new Map(Array.from({ length: ALPHA3.length / 5 }, (_, i) => [ALPHA3.slice(i * 5, i * 5 + 3), ALPHA3.slice(i * 5 + 3, i * 5 + 5)] as const))

/**
 * A country's two-letter code from whatever a source sends: App Store Connect reviews use three letters ("UKR" is
 * Ukraine, never "UK"), storefronts lowercase ("ua"), RevenueCat and PostHog two capitals. Empty when unknown.
 */
export function countryCode(code: string | null | undefined) {
  const c = String(code ?? "").trim().toUpperCase()
  if (/^[A-Z]{3}$/.test(c)) return byAlpha3.get(c) ?? ""
  return /^[A-Z]{2}$/.test(c) ? c : ""
}

/** The country's flag emoji ("🇺🇦"), empty for an unknown code. */
export function flag(code: string | null | undefined) {
  const c = countryCode(code)
  return c ? String.fromCodePoint(...[...c].map((ch) => 0x1f1a5 + ch.charCodeAt(0))) : ""
}

/** "Ukraine" for UA, UKR or ua; the code itself when it is unknown. */
export function countryName(code: string | null | undefined) {
  const c = countryCode(code)
  if (!c) return String(code ?? "")
  try { return (regions ??= new Intl.DisplayNames(["en"], { type: "region" })).of(c) ?? c } catch { return c }
}
let regions: Intl.DisplayNames | undefined

/** "Ukrainian" for uk, "German" for de_DE: Google Play reviews carry the reviewer's language, not a country. */
export function languageName(code: string | null | undefined) {
  const c = String(code ?? "").trim().replace("_", "-")
  if (!c) return ""
  try { return (languages ??= new Intl.DisplayNames(["en"], { type: "language" })).of(c) ?? c } catch { return c }
}
let languages: Intl.DisplayNames | undefined
