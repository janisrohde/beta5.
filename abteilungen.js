// Abteilungen im Laden, Erkennung aus dem Produktnamen und typische Laufwege.
// Reine Logik ohne Oberfläche und ohne Datenbank, damit sie sich einfach testen lässt.

// `alt` = Kategorie-Kennungen aus Version 1/2 (bestehende Produkte bleiben unverändert gespeichert)
export const ABTEILUNGEN = [
    { id: 'obstgemuese', name: 'Obst & Gemüse', alt: ['obst', 'gemuese'] },
    { id: 'brot', name: 'Brot & Backwaren', alt: ['brot'] },
    { id: 'fleisch', name: 'Fleisch, Wurst & Fisch', alt: ['fleisch'] },
    { id: 'kuehl', name: 'Milch, Käse & Eier', alt: ['milch'] },
    { id: 'fruehstueck', name: 'Frühstück, Kaffee & Tee', alt: ['fruehstueck'] },
    { id: 'vorrat', name: 'Nudeln, Reis & Konserven', alt: ['vorrat'] },
    { id: 'sossen', name: 'Soßen, Öl & Gewürze', alt: ['sossen'] },
    { id: 'backen', name: 'Backen', alt: ['backen'] },
    { id: 'suess', name: 'Süßes & Snacks', alt: ['suessig'] },
    { id: 'getraenke', name: 'Getränke', alt: ['getraenke'] },
    { id: 'tiefkuehl', name: 'Tiefkühl', alt: ['tiefkuehl'] },
    { id: 'haushalt', name: 'Haushalt', alt: ['haushalt'] },
    { id: 'pflege', name: 'Pflege & Kosmetik', alt: ['kosmetik'] },
    { id: 'gesundheit', name: 'Gesundheit', alt: ['gesundheit'] },
    { id: 'baby', name: 'Baby', alt: ['baby'] },
    { id: 'tier', name: 'Tierbedarf', alt: ['tier'] },
    { id: 'sonstiges', name: 'Sonstiges', alt: ['sonstiges'] }
];
// Feinere Regale in der Drogerie. Im Supermarkt stehen sie zusammen unter „Pflege & Kosmetik“.
export const PFLEGE_FEIN = [
    { id: 'haare', name: 'Haare', alt: ['haare'] },
    { id: 'gesicht', name: 'Gesicht & Make-up', alt: ['gesicht'] },
    { id: 'koerper', name: 'Körper, Dusche & Hygiene', alt: ['koerper'] },
    { id: 'zahn', name: 'Zähne', alt: ['zahn'] }
];
// Sammelgruppen, die es nur in der Anzeige einer Drogerie gibt
const DROGERIE_GRUPPEN = [{ id: 'lebensmittel', name: 'Lebensmittel & Snacks' }, { id: 'fehlt', name: 'Gibt es hier meist nicht' }];
const ZU_LEBENSMITTEL = new Set(['fruehstueck', 'vorrat', 'sossen', 'backen', 'suess', 'getraenke']);
const NICHT_IN_DROGERIE = new Set(['obstgemuese', 'brot', 'fleisch', 'kuehl', 'tiefkuehl']);
const ALLE = [...ABTEILUNGEN, ...PFLEGE_FEIN];
const ALT_ZU_ABTEILUNG = new Map(ALLE.flatMap(a => a.alt.map(k => [k, a.id])));
const ABTEILUNG_IDS = new Set(ALLE.map(a => a.id));

// Kennung, die gespeichert wird. Die alten Namen bleiben, damit ältere App-Versionen sie verstehen.
export function speicherKategorie(abteilung, name = '') {
    if (abteilung === 'obstgemuese') return istObst(name) ? 'obst' : 'gemuese';
    return ALLE.find(a => a.id === abteilung)?.alt[0] || abteilung;
}

// ===== WÖRTER =====
// Zusammensetzungen erkennt der Vergleich am Wortende: „Vollkornbrot“ → brot, „Hackfleisch“ → fleisch.
const OBST = 'apfel birne banane orange mandarine clementine satsuma zitrone limette erdbeere himbeere blaubeere heidelbeere brombeere johannisbeere stachelbeere preiselbeere cranberry beere kirsche pflaume zwetschge mirabelle pfirsich nektarine aprikose mango ananas melone wassermelone honigmelone weintraube traube kiwi papaya feige dattel grapefruit pomelo granatapfel litschi maracuja passionsfrucht kokosnuss avocado quitte rhabarber physalis drachenfrucht kaki sharon kumquat obst boskoop braeburn pinklady elstar';
const WOERTER = {
    obstgemuese: OBST + ' ' + 'gemuse tomate gurke paprika zwiebel fruhlingszwiebel schalotte knoblauch karotte mohre mohrrube zucchini aubergine brokkoli blumenkohl spinat salat salatkopf kopfsalat eisbergsalat eisberg romana feldsalat rucola endivie radicchio chicoree sellerie lauch porree kohl rotkohl weisskohl spitzkohl rosenkohl wirsing grunkohl chinakohl pak choi erbsenschote zuckerschote bohnen maiskolben kartoffel susskartoffel rube kohlrabi radieschen rettich bete champignon pilz pfifferling steinpilz seitling shiitake ingwer chili chilischote peperoni fenchel spargel artischocke mangold sprossen pastinake kurbis hokkaido schnittlauch petersilie basilikum minze thymian rosmarin salbei dill koriander krauter suppengrun suppengemuse kresse kurkuma meerrettich steckrube topinambur okra blumen blumenstrauss tulpen rosen schnittblumen topfpflanze salatmix smoothiebowl kastanien maronen maroni walnusse',
    brot: 'brot brotchen baguette ciabatta toast toastbrot toastbrotchen brezel laugenstange laugenbrezel laugengeback croissant weckchen weck semmel schrippe fladenbrot pita wrap tortillas wraps burgerbrotchen bagel hefezopf zopf rosinenbrotchen backwaren kuchen torte berliner krapfen donut muffin streuselkuchen teilchen plunder brioche stuten milchbrotchen hotdogbrotchen naan focaccia brotscheiben pumpernickel apfeltasche puddingbrezel kreppel quarkballchen stollen christstollen',
    fleisch: 'fleisch hackfleisch hack gehacktes mett tatar gulasch schnitzel steak filet braten rouladen roulade kotelett kassler rippchen spareribs huhn hahnchen hahnchenbrust hahnchenschenkel hahnchenflugel pute putenbrust putenschnitzel ente gans gansekeule lamm rind schwein kalb wild wurst wurstchen bratwurst bockwurst wiener weisswurst leberwurst leberkase fleischkase salami schinken lyoner mortadella aufschnitt speck bacon chorizo cabanossi landjager mettwurst teewurst blutwurst pastete fisch lachs raucherlachs forelle thunfischsteak kabeljau seelachsfilet garnelen shrimps matjes hering muscheln sushi krabben scampi dorade zander makrele frikadelle frikadellen buletten fleischballchen cevapcici nuggets doner gyros grillfleisch tofu raucher tofuwurst vegetarische veggie falafel serrano parma prosciutto carpaccio suppenhuhn suppenfleisch beinscheibe tafelspitz grillwurst krakauer debreziner rostbratwurst',
    kuehl: 'milch vollmilch frischmilch hmilch hafermilch haferdrink mandelmilch mandeldrink sojamilch sojadrink reismilch buttermilch butter margarine rama lurpak kerrygold kase schnittkase reibekase streukase gouda emmentaler edamer tilsiter appenzeller gruyere bergkase brie camembert gorgonzola roquefort feta hirtenkase schafskase ziegenkase mozzarella burrata ricotta mascarpone parmesan pecorino raclette raclettekase fondue frischkase philadelphia huttenkase kornigerfrischkase schmelzkase scheibenkase halloumi grillkase joghurt jogurt yoghurt skyr quark magerquark topfen sahne schlagsahne schmand creme-fraiche fraiche creme-double saurerahm kefir ayran molke pudding milchreis grutze actimel fruchtzwerge ei eier hefe frischhefe blatterteig pizzateig hefeteig flammkuchenteig murbeteig kuchenteig teigrolle tortellini gnocchi maultaschen schupfnudeln spatzle tzatziki hummus krautersalat krautsalat kartoffelsalat nudelsalat fleischsalat eiersalat feinkostsalat krauterbutter cremefine rahm obazda paula monte',
    fruehstueck: 'kaffee kaffeebohnen kaffeepads kaffeekapseln kaffeepulver espresso cappuccino pads kapseln nespresso senseo dolcegusto filterkaffee tee teebeutel krautertee fruchtetee kamillentee pfefferminztee grunertee schwarztee ingwertee eistee-pulver kakao kakaopulver kaba nesquik ovomaltine musli cornflakes cerealien haferflocken cerealie porridge granola fruhstucksflocken smacks cheerios crunchy marmelade konfiture gelee honig nutella nussnougatcreme schokocreme erdnussbutter erdnussmus mandelmus aufstrich brotaufstrich ahornsirup zuckerrubensirup rubensirup knackebrot zwieback kondensmilch kaffeesahne kaffeemilch kaffeeweisser sussstoff kaffeefilter filtertuten reiswaffel',
    vorrat: 'passiertetomaten gehacktetomaten geschaltetomaten stuckigetomaten nudel pasta spaghetti penne fusilli rigatoni farfalle lasagneplatten lasagneblatter tagliatelle makkaroni spirelli reis basmati jasminreis risotto couscous bulgur quinoa hirse polenta linsen kichererbsen kidneybohnen bohnenkonserve dosentomaten tomatenmark suppe tutensuppe dosensuppe eintopf ravioli konserve konserven dose thunfisch sardinen mais erbsen gurken-glas essiggurken gewurzgurken cornichons oliven kapern sauerkraut rotkraut apfelmus kompott kokosmilch grieß griess tortillas-taco tacos ramen instantnudeln glasnudeln mienudeln wokgemuse fertiggericht kartoffelpuree puree klosse knodel semmelknodel proteinpulver eiweisspulver tacoshells tacoschalen taco burrito enchilada fajita jackfruit nori reisnudeln reispapier fajitakit antipasti artischockenherzen bambussprossen',
    sossen: 'passata tomatensauce tomatensosse pastasauce pesto sauce sosse ketchup mayonnaise mayo senf remoulade sojasauce sojasosse worcestersauce tabasco sriracha grillsauce barbecuesauce ol olivenol sonnenblumenol rapsol sesamol kokosol essig balsamico salz pfeffer gewurz gewurze paprikapulver currypulver curry kurkumapulver zimt muskat oregano kummel bruhe gemusebruhe huhnerbruhe bruhwurfel sirup zitronensaft bratensosse sossenbinder croutons rostzwiebeln dip salsa salsasauce tacosauce tacososse guacamole kasesauce dressing salatdressing salatsosse salatsauce vinaigrette hollandaise aioli bbq burgersauce currysauce susssauersauce teriyaki teriyakisauce hoisin austernsauce fischsauce harissa sambal oelek chilisauce chiliflocken chilipulver mole relish chutney tomatenketchup curryketchup cocktailsauce knoblauchsauce sahnesauce bechamel miso wasabi tahini tahin knoblauchpulver zwiebelpulver lorbeer nelken anis kardamom majoran cayennepfeffer brathahnchengewurz tacogewurz gewurzmischung fond bouillon tomatenpesto sossenpulver',
    backen: 'mehl weizenmehl dinkelmehl zucker puderzucker rohrzucker vanillezucker gelierzucker backpulver natron starke speisestarke puddingpulver gotterspeise gelatine schokotropfchen streusel zuckerstreusel kuvertüre kuverture backaroma rosinen mandeln haselnusse nusse gemahlene kokosraspel sesam leinsamen chiasamen sonnenblumenkerne kurbiskerne pinienkerne semmelbrosel paniermehl backmischung tortenguss trockenhefe agavendicksaft backzutaten mandelblattchen mandelstifte kakaonibs vanilleschote vanilleextrakt lebensmittelfarbe marzipanrohmasse backoblaten oblaten muffinformchen puddingpulver kokosmehl mandelmehl grieszucker',
    suess: 'schokolade schoko schoki tafel praline pralinen konfekt truffel riegel mars snickers twix bounty milkyway kitkat lion hanuta duplo raffaello rocher toffifee merci celebrations kinderriegel kinderschokolade kinderbueno uberraschungsei uberraschungseier schokobons smarties maltesers m&ms rittersport toblerone lindt milka gummibarchen haribo trolli maoam nimm2 fruchtgummi lakritz weingummi brausebonbon bonbon lutscher karamell toffee mentos tictac kaugummi kaugummis kekse keks cookie platzchen waffel butterkeks oreo prinzenrolle spekulatius zimtsterne lebkuchen dominosteine makronen amaretti cantuccini loffelbiskuit chips pringles kartoffelchips tortillachips nachos doritos flips erdnussflips erdnusse salzstangen cracker salzbrezeln popcorn studentenfutter nussmix cashewkerne cashews pistazien knabberzeug snack snacks musliriegel proteinriegel eiweissriegel knoppers balisto pickup schokohase schokoladenhase weihnachtsmann osterei ostereier marshmallow marzipan nougat adventskalender sussigkeit sussigkeiten sussigkeiten naschzeug fruchtschnitte',
    getraenke: 'wasser mineralwasser sprudel stilleswasser saft apfelsaft orangensaft osaft multivitaminsaft traubensaft tomatensaft schorle apfelschorle limo limonade cola pepsi fanta sprite mezzomix spezi eistee energydrink energy redbull monster bier radler weizen weizenbier pils pilsener alkoholfreies wein rotwein weisswein rosewein roseweine sekt prosecco champagner aperol gin wodka rum whisky likor schnaps korn gluhwein smoothie getranke getrank drink tonic gingerale bitterlemon malzbier karamalz isodrink bionade saftschorle nektar cider apfelwein ebbelwoi bier-kasten kasten wasserkasten kombucha durstloscher caprisun',
    tiefkuehl: 'tiefkuhl tiefkuhlpizza tiefgekuhlt tk gefroren pizza eis speiseeis eiscreme vanilleeis schokoeis schokoladeneis erdbeereis wassereis stieleis softeis eiswurfel magnum cornetto solero calippo langnese cremissimo pommes pommesfrites kroketten wedges rostitaler rosti fischstabchen rahmspinat blubb iglo wagnerpizza oetkerpizza fruhlingsrollen lasagne schlemmerfilet kartoffelpuffer eistorte sorbet ofenkase baguettes flammkuchen backfisch crushedice',
    haushalt: 'waschmittel vollwaschmittel colorwaschmittel feinwaschmittel weichspuler fleckenentferner fleckensalz bleiche spulmittel spuli geschirrspulmittel spulmaschinentabs tabs geschirrtabs spulmaschinensalz spulmaschinenpulver klarspuler entkalker rohrreiniger abflussreiniger reiniger putzmittel allzweckreiniger badreiniger wcreiniger toilettenreiniger glasreiniger fensterreiniger kuchenreiniger backofenreiniger bodenreiniger essigreiniger zitronenreiniger scheuermilch desinfektionsmittel desinfektionsspray hygienespuler toilettenpapier klopapier kuchenpapier kuchenrolle zewa serviette servietten mullbeutel mullsack mullsacke mulltute mulltuten biobeutel biomullbeutel gefrierbeutel ziploc frischhaltefolie alufolie backpapier butterbrotpapier brotpapier schwamm spulschwamm lappen spullappen putzlappen mikrofasertuch putztuch staubtuch spulburste besen kehrblech wischmopp mopp staubsaugerbeutel lufterfrischer raumduft duftkerze kerze kerzen teelicht teelichter batterie batterien knopfzelle akku ladekabel gluhbirne lampe leuchtmittel streichholz streichholzer feuerzeug klebeband tesa tesafilm paketband briefumschlag briefmarken kugelschreiber stift stifte bleistift schreibblock heft schulheft collegeblock geschenkpapier geschenkband karte geburtstagskarte grillkohle holzkohle grillanzunder anzunder bioethanol alcohol pinsel farbe schrauben nagel dubel kleber sekundenkleber trinkhalme zahnstocher einweggeschirr pappteller haushaltshandschuhe gummihandschuhe wascheklammern backformchen muffinformchen klobursten kloburste wcstein wcsteine duftspuler blumenerde dunger handfeger eimer spule imprägnierspray schuhcreme',
    haare: 'shampoo haarshampoo conditioner spulung haarkur haaröl haarol haarspray haargel haarwachs haarfarbe tonung trockenshampoo enthaarungscreme pantene schwarzkopf haargummi haargummis haarklammern haarburste kamm haarmaske haarschaum schaumfestiger haarreif haarspange zopfgummi glatteisen lockenstab haarserum haarpuder',
    gesicht: 'gesichtscreme tagescreme nachtcreme augencreme gesichtsmaske serum toner mizellenwasser waschgel gesichtswasser peeling abschminktucher abschminkpads makeupentferner makeup foundation concealer puder rouge highlighter bronzer primer lippenstift lipgloss lippenpflege labello lippenbalsam mascara wimperntusche eyeliner kajal lidschatten nagellack nagellackentferner wattepads loreal maybelline essence catrice cerave feuchttucher-gesicht schminke pinzette augenbrauenstift wimpernzange feuchtigkeitscreme bbcream fixierspray settingspray lipliner nagelol kunstliche wimpern makeupschwamm pinselset tuchmaske gesichtsol reinigungsschaum micellar wimpernserum',
    koerper: 'duschgel duschcreme badesalz schaumbad badezusatz badekugel bodylotion korperlotion korpercreme handcreme fusscreme seife flussigseife handseife nagelfeile sonnencreme sonnenschutz aftersun selbstbrauner deo deodorant deoroller deospray parfum aftershave rasierschaum rasiergel rasierer rasierklinge rasierklingen epilierer wattestabchen watte tampon tampons binde binden slipeinlage slipeinlagen damenbinden creme nivea dove garnier isana balea alverde weleda neutrogena eucerin palmolive gillette wilkinson taschentuch taschentucher tempos tempo kosmetiktucher nagelschere kondome gleitgel eaudetoilette eaudeparfum bodyspray bodybutter korperol massageol waschlappen intimwaschlotion periodenunterwasche menstruationstasse hygienespray handdesinfektion fussbad hornhautraspel toilettentuchlein',
    zahn: 'zahnpasta zahncreme zahnburste zahnbursten zahnseide mundspulung mundwasser zahnreinigung interdentalbursten colgate elmex zahnburstenkopfe aufsteckbursten zungenreiniger prothesenreiniger odolmed3 meridol sensodyne blendamed dentalfloss',
    pflege: 'kosmetik kosmetikartikel drogerieartikel',
    gesundheit: 'pflaster verband wundsalbe wundgel desinfektion schmerztabletten ibuprofen paracetamol aspirin nasenspray hustensaft hustenbonbon hustenbonbons halstabletten lutschtabletten vitamine vitamin vitaminc magnesium zink eisentabletten brausetabletten nahrungserganzung tabletten medikament medikamente salbe voltaren fieberthermometer kuhlpad warmepflaster warmflasche kontaktlinsenflussigkeit kontaktlinsen augentropfen ohrstopsel abfuhrmittel erkaltungsbad erkaltungstee kreatin omega3 elektrolyte',
    baby: 'windel windeln pampers feuchttucher feuchtetucher babybrei brei glaschen babynahrung babymilch premilch folgemilch schnuller babyol babypuder babyshampoo wundcreme stilleinlagen flaschchen lätzchen babyflasche',
    tier: 'katzenfutter hundefutter futter nassfutter trockenfutter tierfutter vogelfutter fischfutter katzenstreu streu leckerli hundeleckerli kauknochen katzenmilch heu einstreu hasenfutter kaninchenfutter hamsterfutter meisenknodel kotbeutel whiskas felix sheba pedigree'
};

export function falten(s) {
    return String(s || '').toLocaleLowerCase('de')
        .replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[’'`´]/g, '');
}
// Einfache Grundform: Äpfel/Apfel, Bananen/Banane, Joghurts/Joghurt
export function stamm(w) {
    const f = falten(w);
    if (f.length <= 3) return f;
    return f.replace(/(ern|en|er|es|n|e|s)$/, m => (f.length - m.length >= 3 ? '' : m));
}

const EXAKT = new Map();
const STAMM = new Map();
const ENDUNGEN = [];
for (const [abt, liste] of Object.entries(WOERTER)) {
    for (const roh of liste.split(/\s+/)) {
        const w = falten(roh).replace(/-/g, '');
        if (!w) continue;
        if (!EXAKT.has(w)) EXAKT.set(w, abt);
        const s = stamm(w);
        if (s.length >= 4 && !STAMM.has(s)) STAMM.set(s, abt);
        // Kurze Wörter nur gezielt als Wortende zulassen, sonst wird „Reis“ zu „Eis“
        if (w.length >= 4 || ['ol', 'tee'].includes(w)) ENDUNGEN.push([w, abt]);
    }
}
ENDUNGEN.sort((a, b) => b[0].length - a[0].length);
/** Kennt die App genau dieses Wort (auch in Mehrzahl oder als Beiwort)? */
export function kenntWort(w) {
    const f = falten(w).replace(/-/g, '');
    return EXAKT.has(f) || STAMM.has(stamm(f)) || NEBENWOERTER.has(f);
}

const OBST_STAEMME = new Set(OBST.split(' ').map(stamm));

function istObst(name) {
    return falten(name).split(/[^a-z0-9&]+/).some(t => OBST_STAEMME.has(stamm(t)) || [...OBST_STAEMME].some(o => o.length > 4 && stamm(t).endsWith(o)));
}

// Wörter, die nichts über die Abteilung sagen oder sie nur beschreiben
const NEBENWOERTER = new Set('bio frisch frische frischer frisches gross grosse klein kleine rot rote roter grun grune gelb gelbe weiss weisse schwarz schwarze braun braune laktosefrei laktosefreie vegan vegane light zero glutenfrei glutenfreie fettarm fettarme ohne mit fur von vom aus im in der die das und oder packung pack dose flasche becher tute glas bund netz stuck kilo liter gramm kg g l ml mama papa kinder neue neuer neues gute guter gutes billig regional'.split(' '));

/**
 * Abteilung aus dem Produktnamen.
 * @returns {{id: string, sicher: boolean}} sicher=false: nichts erkannt („Sonstiges“)
 */
export function erkenneAbteilung(name) {
    const text = falten(name);
    const tokens = text.split(/[^a-z0-9&]+/).filter(Boolean);
    if (!tokens.length) return { id: 'sonstiges', sicher: false };

    // Tiefkühl gewinnt immer: „TK Himbeeren“, „gefrorene Erbsen“, „Spinat tiefgekühlt“
    if (tokens.some(t => t === 'tk' || /^(tiefkuhl|tiefgekuhlt|gefroren)/.test(t))) return { id: 'tiefkuehl', sicher: true };

    // Nachbarwörter zusammenziehen: „Kinder Schokolade“, „Creme fraiche“, „Milky Way“
    const kandidaten = [];
    const ohneIdx = tokens.findIndex(t => ['ohne', 'mit', 'fur', 'gegen', 'zum', 'zur'].includes(t));
    const kern = ohneIdx > 0 ? tokens.slice(0, ohneIdx) : tokens;
    for (let i = 0; i < kern.length; i++) {
        if (i + 1 < kern.length) kandidaten.push([kern[i] + kern[i + 1], 3 + i]);
        kandidaten.push([kern[i], NEBENWOERTER.has(kern[i]) ? -5 : i]);
    }

    let best = null;
    const merke = (abt, punkte) => { if (!best || punkte > best.punkte) best = { abt, punkte }; };
    for (const [w, pos] of kandidaten) {
        if (EXAKT.has(w)) merke(EXAKT.get(w), 1000 + w.length * 3 + pos);
        else if (STAMM.has(stamm(w))) merke(STAMM.get(stamm(w)), 985 + w.length * 3 + pos);
        else {
            // Letztes Glied zählt: „Hackfleisch“, „Olivenöl“, „Vanilleeis“
            const s = stamm(w);
            const treffer = ENDUNGEN.find(([e]) => w.length > e.length + 1 && (w.endsWith(e) || (e.length >= 5 && s.length > stamm(e).length + 1 && s.endsWith(stamm(e)))));
            if (treffer) merke(treffer[1], 500 + treffer[0].length * 3 + pos);
            else if (/(vanille|schoko|schokoladen|erdbeer|frucht|nuss|milch|joghurt|zitronen)eis$/.test(w)) merke('tiefkuehl', 600);
            else {
                const vorne = ENDUNGEN.find(([e]) => e.length >= 5 && w.startsWith(e));
                if (vorne) merke(vorne[1], 100 + vorne[0].length * 3 + pos);
            }
        }
    }
    return best ? { id: best.abt, sicher: true } : { id: 'sonstiges', sicher: false };
}
/** Steht der ganze Name so in der Wortliste? Dann muss die KI nicht gefragt werden. */
export function genauBekannt(name) {
    const t = falten(name).split(/[^a-z0-9&]+/).filter(w => w && !NEBENWOERTER.has(w) && !/^\d+$/.test(w)), w = t.join('');
    return !!w && t.length < 3 && (EXAKT.has(w) || (t.length === 1 && STAMM.has(stamm(w))));
}

const GLEICHER_NAME = {
    getraenke: ['getranke', 'getrank', 'trinken'], obstgemuese: ['obst', 'gemuse', 'obst & gemuse', 'obst und gemuse'],
    brot: ['brot', 'backwaren', 'backer', 'backerei', 'brot & backwaren'], fleisch: ['fleisch', 'wurst', 'fisch', 'fleisch & wurst', 'metzger'],
    kuehl: ['milchprodukte', 'kuhlregal', 'kase'], tiefkuehl: ['tiefkuhl', 'tk', 'tiefkuhlprodukte', 'gefrorenes'],
    suess: ['sussigkeiten', 'susses', 'snacks'], haushalt: ['haushalt', 'putzmittel'], pflege: ['kosmetik', 'pflege', 'drogerie'],
    tier: ['tier', 'tiere', 'tierfutter', 'tierbedarf'], baby: ['baby'], gesundheit: ['gesundheit', 'apotheke', 'medikamente'],
    fruehstueck: ['fruhstuck', 'kaffee & tee'], vorrat: ['vorrat', 'konserven', 'nudeln'], sossen: ['sossen', 'gewurze', 'saucen'], backen: ['backen', 'backzutaten'], sonstiges: ['sonstiges']
};
function abteilungFuerEigene(cat) {
    const n = falten(cat.name).trim();
    return Object.keys(GLEICHER_NAME).find(id => GLEICHER_NAME[id].includes(n)) || null;
}

/**
 * Abteilung eines gespeicherten Produkts. Nur für die Anzeige, es wird nichts umgeschrieben.
 * Reihenfolge: eigene Kategorie → von Hand gewählt → gemerkte Wahl → bekanntes Wort → KI → ähnliches Wort → alte Kategorie.
 */
export function abteilungVon(produkt, { eigene = [], gemerkt = {}, ki = {} } = {}) {
    const kat = produkt.category || 'sonstiges';
    const eigeneKat = eigene.find(c => c.id === kat);
    if (eigeneKat) return abteilungFuerEigene(eigeneKat) || eigeneKat.id;
    const alsAbteilung = ALT_ZU_ABTEILUNG.get(kat) || (ABTEILUNG_IDS.has(kat) ? kat : 'sonstiges');
    if (produkt.catBy === 'hand') return alsAbteilung;
    const merk = gemerkt[merkSchluessel(produkt.name)];
    if (merk) {
        const e = eigene.find(c => c.id === merk);
        if (e) return abteilungFuerEigene(e) || e.id;
        if (ALT_ZU_ABTEILUNG.has(merk)) return ALT_ZU_ABTEILUNG.get(merk);
    }
    const vonKi = ki[merkSchluessel(produkt.name)];
    if (ABTEILUNG_IDS.has(vonKi) && vonKi !== 'sonstiges' && !genauBekannt(produkt.name)) return vonKi;
    const erkannt = erkenneAbteilung(produkt.name);
    return erkannt.sicher ? erkannt.id : alsAbteilung;
}

export function merkSchluessel(name) {
    return falten(name).split(/[^a-z0-9]+/).filter(Boolean).map(stamm).join('_').slice(0, 80) || '_';
}

export function abteilungName(id, eigene = []) {
    return [...ALLE, ...DROGERIE_GRUPPEN].find(a => a.id === id)?.name || eigene.find(c => c.id === id)?.name || 'Sonstiges';
}

// ===== LÄDEN UND LAUFWEGE =====
// Typischer Weg vom Eingang zur Kasse. Jede Filiale kann anders sein, deshalb lernt die App mit.
// Grundlage: Kaufland-Presse (Aufbau einer Filiale), Marktplan Marktkauf, Storechecks der
// Lebensmittel Zeitung (Lidl, Aldi, Rewe), Berichte der Lebensmittel Praxis (Rewe).
const HAUSHALT = ['baby', 'pflege', 'gesundheit', 'haushalt', 'tier'];
const WEG_SUPERMARKT = ['obstgemuese', 'brot', 'fleisch', 'kuehl', 'fruehstueck', 'backen', 'vorrat', 'sossen', ...HAUSHALT, 'tiefkuehl', 'suess', 'getraenke'];
// Lidl: Obst und Backshop vorn, Kühlung im ersten Gang, Tiefkühl kurz vor der Kasse (sagt Lidl selbst)
const WEG_LIDL = ['obstgemuese', 'brot', 'kuehl', 'fleisch', 'fruehstueck', 'backen', 'vorrat', 'sossen', 'suess', 'getraenke', ...HAUSHALT, 'tiefkuehl'];
// Aldi Süd: Obst am Eingang, direkt daneben Fleisch und Fisch gekühlt, dann Frühstück und Brot
const WEG_ALDI = ['obstgemuese', 'fleisch', 'brot', 'fruehstueck', 'backen', 'vorrat', 'sossen', 'suess', 'getraenke', 'kuehl', 'tiefkuehl', ...HAUSHALT];
// Penny: Süßwaren direkt nach dem Obst, Kühlung am anderen Ende, Tiefkühl vor den Kassen
const WEG_PENNY = ['obstgemuese', 'brot', 'suess', 'fruehstueck', 'backen', 'vorrat', 'sossen', 'getraenke', ...HAUSHALT, 'fleisch', 'kuehl', 'tiefkuehl'];
const WEG_NETTO = ['obstgemuese', 'brot', 'fleisch', 'kuehl', 'fruehstueck', 'backen', 'vorrat', 'sossen', 'suess', ...HAUSHALT, 'tiefkuehl', 'getraenke'];
const WEG_KAUFLAND = ['obstgemuese', 'brot', 'fruehstueck', 'backen', 'vorrat', 'sossen', 'suess', 'fleisch', 'kuehl', 'tiefkuehl', ...HAUSHALT, 'getraenke'];
const WEG_EDEKA = ['obstgemuese', 'brot', 'fruehstueck', 'fleisch', 'kuehl', 'backen', 'vorrat', 'sossen', 'suess', 'baby', 'pflege', 'gesundheit', 'tier', 'haushalt', 'tiefkuehl', 'getraenke'];
// Drogerien veröffentlichen keinen Lageplan. Üblich: Haare und Kosmetik vorn, Haushalt und Baby hinten.
const WEG_DROGERIE = ['haare', 'gesicht', 'koerper', 'pflege', 'zahn', 'gesundheit', 'lebensmittel', 'haushalt', 'tier', 'baby'];

export const LAEDEN = [
    { id: 'rewe', name: 'Rewe', weg: WEG_SUPERMARKT },
    { id: 'lidl', name: 'Lidl', weg: WEG_LIDL },
    { id: 'aldi', name: 'Aldi', weg: WEG_ALDI },
    { id: 'edeka', name: 'Edeka', weg: WEG_EDEKA },
    { id: 'kaufland', name: 'Kaufland', weg: WEG_KAUFLAND },
    { id: 'penny', name: 'Penny', weg: WEG_PENNY },
    { id: 'netto', name: 'Netto', weg: WEG_NETTO },
    { id: 'tegut', name: 'tegut', weg: WEG_SUPERMARKT },
    { id: 'dm', name: 'dm', weg: WEG_DROGERIE, drogerie: true },
    { id: 'rossmann', name: 'Rossmann', weg: WEG_DROGERIE, drogerie: true },
    { id: 'mueller', name: 'Müller', weg: WEG_DROGERIE, drogerie: true },
    { id: 'anderer', name: 'Anderer Laden', weg: WEG_SUPERMARKT }
];
export const STANDARD_WEG = WEG_SUPERMARKT;
export const istDrogerie = laden => !!LAEDEN.find(l => l.id === laden)?.drogerie;
/** Heißt die Liste wie ein Laden („dm“, „Einkauf Rewe“)? */
export function ladenAusName(name) {
    const w = falten(name).split(/[^a-z0-9]+/);
    return LAEDEN.find(l => l.id !== 'anderer' && w.includes(falten(l.name)))?.id || null;
}
/** Unter welcher Überschrift steht eine Abteilung in diesem Laden? */
export function gruppeIn(laden, id, name = '') {
    if (!istDrogerie(laden)) return PFLEGE_FEIN.some(a => a.id === id) ? 'pflege' : id;
    // Pflanzendrinks und Trockenware führen Drogerien, auch wenn sie im Supermarkt woanders stehen
    if (NICHT_IN_DROGERIE.has(id) && /(hafer|mandel|soja|reis|kokos|dinkel|barista).{0,8}(drink|milch|cuisine)|haferdrink|oatly|dmbio|enerbio|quetsch|trocken(obst|fruchte)|knacke|zwieback/.test(falten(name))) return 'lebensmittel';
    return ZU_LEBENSMITTEL.has(id) ? 'lebensmittel' : NICHT_IN_DROGERIE.has(id) ? 'fehlt' : id;
}
/** Abteilungen, die man in diesem Laden von Hand wählen kann */
export const auswahlIn = laden => (istDrogerie(laden) ? [...PFLEGE_FEIN, ...ABTEILUNGEN.filter(a => a.id !== 'pflege')] : ABTEILUNGEN);

/** Vollständige Reihenfolge: gelernter Weg, dann typischer Weg, eigene Abteilungen, „Sonstiges“ zuletzt. */
export function wegFuer(ladenId, { gelernt = null, eigene = [] } = {}) {
    const typisch = LAEDEN.find(l => l.id === ladenId)?.weg || STANDARD_WEG;
    const eigeneIds = eigene.filter(c => !abteilungFuerEigene(c)).map(c => c.id);
    const ende = istDrogerie(ladenId) ? ['sonstiges', 'fehlt'] : ['sonstiges'];
    const gueltig = new Set([...typisch, ...eigeneIds, ...ende]);
    const basis = [...typisch, ...eigeneIds, ...ende];
    if (!Array.isArray(gelernt) || !gelernt.length) return basis;
    const weg = [...new Set(gelernt.filter(id => gueltig.has(id)))];
    // Fehlendes an der Stelle einfügen, an der es im typischen Weg steht
    basis.forEach((id, i) => {
        if (weg.includes(id)) return;
        let pos = 0;
        for (let k = i - 1; k >= 0; k--) { const p = weg.indexOf(basis[k]); if (p >= 0) { pos = p + 1; break; } }
        weg.splice(pos, 0, id);
    });
    return weg;
}

/**
 * Aus der Reihenfolge des Abhakens den echten Weg ableiten.
 * Verändert nur die Abteilungen, die wirklich besucht wurden; der Rest behält seinen Platz.
 */
export function lerneWeg(bisher, besucht) {
    const folge = [...new Set(besucht)].filter(id => bisher.includes(id) && !['sonstiges', 'fehlt'].includes(id));
    if (folge.length < 3) return null;
    const plaetze = folge.map(id => bisher.indexOf(id)).sort((a, b) => a - b);
    const neu = [...bisher];
    plaetze.forEach((p, i) => { neu[p] = folge[i]; });
    return neu.every((id, i) => id === bisher[i]) ? null : neu;
}
