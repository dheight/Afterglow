'use strict';

// Android transport and cursor adaptation of redgifs-slideshow.cjs.
(() => {
const CATEGORY_TITLES = ["Just Boobs","Blowjobs","Thick Booty","Legal Teens","Lips That Grip","Amateur Girls","Real Orgasms","Tik Tok","Real Couples","Rough Sex","Creampies","Girls Finishing The Job","Goth Girls","Phat Ass White Girls","Anal Sex","Latinas","On All Fours","Money Shots","At Work","Adorable Porn","Horny Cougars","Squirters","Face Fucking","Curvy Chicks","Hotwife Lifestyle","Just Pussy","Covered in Cum","Girls With Glasses","She Fucks Him","Throated","NSFW Cosplay","Freeuse Fantasy","Forced Orgasms","Pussy From Behind","Hanime","Redheads","Rule 34","Bigger Than You Thought","Fit Girls","Shaved Pussies","Girl on Girl","Trans Women","Petite Chicks","When It Goes In","Transparent Clothing","Sex Toys","Upskirt Tease","Tight Assholes","Pale Girls","Korean NSFW","Facials","Hot Girls With Tattoos","Celebs","Sexy Lingerie","Porn in 60 seconds","Girls Playing","Pussy Grool","Group Fucking","Cucked","Cute Butts","Group Sex Parties","Girls In Yoga Pants","Gloryholes","Ass Clap","Pussy Spreading","TittyDrop","JiggleFuck","Ebony Girls","Girls Showering","Real BDSM","Pornstars","Tiny Tits","Hold The Moan","Western Hentai","Japanese NSFW","Multiracial","Face Riding","Mexican Girls","Oiled","Girls Kissing","Suicide Girls","Innie","Futa","Indian Babes","On/Off","Plugged","Women Of Color","Changing Rooms","Fauxcest","Selfies","Cuck Queaning","Undies","PAAG","Cum lovers","Being Ignored","Wearing Stockings","Breeding","Porn In Fifteen Seconds","Chubby Girls","Asshole Behind Thong","Thongs","Overwatch Porn","Watch It For The Plot","Anal Orgasms","Cam Girls","Fair-Haired","3Somes","Cum Haters","Jilling","Femme Fatales","Bikinis","Girls With Neon Hair","Pale Nipples","Ecchi Anime","Pregnant Porn","Prone Boning","Exposed In Public","Trans Cumshots","Big Areolas","Public Cum Sluts","Long Sexy Legs","Anal JOI","OnlyFans Creators","Captions","Plow Fucking","Animated Sex","Bubble Butt","Bimbos","Anal Dildo","Cheating","Female Masturbation","2dicks1chick","Hentai Bondage","Lactation","Women with Tanlines","Breast Envy","Forty Five Fifty Five","Short Hair Chicks","Slutty MILFs","Eraser Nipples","Vintage Porn","Cumshot In Mouth","Goon","Masturbation","Hairy Girls","Begging For Cum","Thigh Gap","Alt Girls","Puffies","Age Gap","Big Tits","Asian Creampies","Cum From Anal","You're So Big","Breeding Captions","Big Asses","Throat Fucking","Bad Dragon Toy Lovers","Asian sex","Sissygasm","Genshin Impact Hentai","Facial Expressions","Double Penetration","Solo Public","Sexy Frex","Playboy Playmates","Bouncing Boobs","Throatpies","Beautiful Transwomen","Used Wives & Girlfriends (Captions)","The Spiciest of Spicy Content 🌶️","Anal Squirting","Real Girls on TikTok","Almost Caught In The Bathroom","Thick Fit","Acoustic Backshots","Slut Captions","Cumslut","Fucking Machines","Asian Pussy","Anal Creampie","Amateur Interracial","Dirty Talk","Huge Cumshots","Giant Dildos","Peeing","Beautiful Shemale Ass","Blowjob Sluts","Homemade","90s Porn","Swingers","Cheating Wife","Transdom","Swallow","Ass Worship","Feet","Public Nudity","Ladyboys","3D Porn","Pulsating Cumshots","Skinny Girls","Begging","Handjobs","Forced Creampie","Amateur Wives","Anal Belly Bulging","Compilations","Busty Petite","Cuckolding","Natural Tits","Back Arched","Indian Sluts","Ladyboy Cum","Ebony Ass","Transbian","Pawg Squirters","Ass Licking","CNC (Consensual Non-Consent)","MILFs Over 30","Tongue Job","Big Clits","Animated With Sound","JOI (Jerk Off Instructions)","Beat It Up","Edging","Slim thick baddies","Solo","Clothed Masturbating","Dripping Mouth Cum","E-Girls","Stepsis","Lips & Tongues","Orgasmic Contractions","Microchastity","Massage Porn","Female Orgasms","Beautiful Porn","Public Fucking","Cum Kissing","Gangbang Creampie","Caught Porn","Big Pussy Lips","Mature & Naughty","Ass Spread & Feet","BNWO Movement","Rolling eyes","Painal","Chastity","MMF","Natural Big Tits","Gaping Ass","Legs Spread","Asian MILF","After Suck","Babysitters","Blacked","TS Lingerie","Bisexual","Natural Ass","Anal Queens","Blonde Pawgs","Facing Camera","JAV (Japanese Adult Video)","Feminizing Hypnosis","Desi","Ball Worship","Monster Sex","Lesbian Strapon","Alotta Vagina","Mature: Over 50","Big Loads","Piss Sluts","Ball Sucking","Chastity Cuckolding","African Queens","Cockdoulas","Small Blondes","Arab Hotwife","ATOGM (Ass To Other Girls Mouth)","Cumwalk","Sisters & Mothers (Roleplay)","Spit In Mouth","Audio","FaceSitPOV","Bare Face","Real Outdoor Enjoyers","Black Owned White Wives","Petite Asians","Trans Selfcum","Clapping Boobs","Close Up","Exposed To Strangers","Eye Rolling Orgasms","Cum On Boobs","Choking Girls","Mating Press","Insertions","Hypno Play","Missionary Creampie","Ahegao With Sound","Dogging","Doggystyle Hanging Tits","Jerk Off Instructions","Hubby's View","Trans Creampie","Beautiful Women With Beautiful Pussy","PMV Clips","Fitness Girls","Fisting","Dry humping","Ass On The Glass","Homewrecking","Femdom Cum Feeding","Sensual Sloppy","Stretching","Gaping","Asian Femdom","Pussy Frosting","Twerk","Missionary Soles","GirlsNextDoor","Frotting","Feet Heaven","Owner233","Spitroasted","Self Titty Suck","Blowbang Bukkake","Self Sucking / Licking","Arizona Girls","Stand & Carry","High Heels","Cumkiss","Indian Femdom","Tiny Waisted Hotties","AhegaoFace","Celeb Nude Debut","Girls And Cum ONLY","Asshole & Pussy","Old v Young","Country Girls","Public Urination","Assjob","Petite Sluts","DDLG (Daddy Dom/Little)","Amateur Models","Sloppy Sex","Solo Males","BDSM Humiliation","Armpits","Gooning & Edging For Goddess","Cis Women Fucking Trans Women","Outfits!","FitMilfs","FemDom POV","Embarrassed Naked Females","Sloppy Seconds","Sloppy Lesbian Kissing","Fake Boobs","Schoolgirls","Dancing","Furry","Lesbian Rimjob","Stuffed Pussy","Anal Dirty Talk","Gagging","Squealing Babes","Dirty Talking Cuckolds","Squat Fuck","SheCock","Fake Cum","Thong Bodysuits","Head","Made to Squirt","European Babes","Sexy Eyes","Eye Contact With The Camera","Ass Smothering","Cheating Captions","Doggy Facing Camera","Big Booty Whooty","Golden showers","Thigh Socks","Braless","College Sluts","Futa Milking","Cum Coaxing","Tight leggings","Sneaky Porn","Censored","Everything Wet And Messy","Blowbang","Hyperspermia","Girls Getting Face Slaps","For Daddy","Creamy Pussy","Bi Kinky","X-Change","Underneath","Ruined Orgasms","Monster Girls","Loose Holes","Feet & Fuck","Nursing Handjob","Blonde Cumsluts","Cucked by your Bully","Bi Cucking","Braceface","Girls Saying Daddy","Pee Swallowing","Beta Safe Blowjobs","Step Fantasy","Mom Bods","MILF Riding","Flashing Boobs","Cum On Clothes","CumShot Compilation","Anal Gape","Crossdresser","Sex Doll","Ebony Exhibitionist","FemDom Humiliation","FamKink","T Girl Flop","Hairy Sluts!","Throwing It Back","Funny Porn","Snapchat Captions","Mature Indian","Misogyny Roleplay","AsianGirlsNSFW","Real Cellphone Clips","OnlyFans365","Hung Like A Horse","Trans Bubble Butts","Accidental Trans Orgasms","Massive Creampies","Phone Cheating","Big Tits Cumshots","Make Daddy Cum","Sexy Cellulite","Thick & BBW Babes","Femdom Handjobs","Brides","MILF Blowjobs","Cat Girls","CHINESE NSFW","Lesbian Breast Worship","Clown Girls","Pumped Pussy","See Through Panty","Huge Insertions / Giant Dildos","Big Titty Bimbos","Cowgirl Soles","Dildo Cuckold","Naughty Asians","Cowgirl POV","Submissive Couples","Cum Eating Instructions","Cum On Stomachs","Ebony Couples","Pussy Wedgie","Interracial Creampie","Slave Girls","MILF Pornstars","Kerala Babes","Voluptuous BBW","Tits Sucking","Hairy","Cum Swallowing Sluts","DVP (Double Vaginal Penetration)","Hands Free Anal Orgasm","Dildo Riding","Feet Up Trans","Sit On My Camera","Cum On Feet","Thick Redheads","Alien","Fleshlight","SPH Humiliation","Reverse Blowbang","Prolapses","Trans Babes Getting A Blowjob","Mouth Kink","Jug Fuckers","Fursuit Sex","No Touch Orgasm","Real Tease","Double Barrel Blowjobs","FPOV","Squirting Lesbians","Tittyfucking","Jilling Cumsluts","Sexy Exhibition","Tittyfuck Cumshot","Creampie Eating","BBW Facesitting","Lesbian POV","Breast Expansion","Dripping Pussy","Waist To Hip Chicks","Handsfree Boning","Colombian","Trans Riding While Hard","Brunette PAWGs","Legs Up","African Chicks","Popshots","On Her Knees","Instagram","JAV Big Butt","Playful","In The Car","Cum Compilations","Bottoms Cumming","Fat Pussy","Clit Rubbing","Up-Close Pussy","Ankle Socks","Outercourse","Muscle Mommies","Wifesharing","FemDom Chastity","Russian Amateur Girls","Badonkadonk (Big Ebony Ass)","Foot Queen","Pierced NSFW","Latex","Short Shorts","Piss POV","Cowgirl Creampies","Streamer Girls","Short Girls","Freeuse Hotwife","Farting","Video Game Porn","Audio Erotica","Clit Suckers","Sexy Pawg Riding","Hair Pulling","Sidewinders","UwU Heaven","Findom","Mean Girls","Outie Pussies","Busty Sluts","Dirty Panties","Legs From Behind","Bi Captions","Heteroflexible","Make Me Bi","Gape Fart","BNWO Whiteboys","Cum On Small Tits","Hucow","JAV Moms","Pegging POV","Camel Toes","Ahegao Girls","Supine Blowjobs","Riding With Feet","Canada","Indian Hotwife","Clothing Fetish","Cum Assistants","Old/Young Lesbians","Hot BBW Moms Who Want Love Too","Public Chastity","Ass To Mouth Buttplug Babes","Bush Lovers","Deepthroat Training","Squirting Camgirls","Drool/Spit","Prejac Training","Tits On A Stick","Big Bump","Watching Cucks","Reverse Pegging","Large Labia","Anal Riding","Cumpilations","BBA (Big Beautiful Angels)","Amazon Position","Minimal Contact Cum","Asian Blowjobs & Cumshots","Slutty Girlfriends","Shemale Fucks Him","Shortstack","Porn Edits","Eyes On Camera Kissing","Transmasc","Pussy Eating","Trans Goths","Spanish Sluts","Cute Trans","Real Femdom","Spankings","Footjob Cum","Black Femmes","Size Queen","Foot Worship","Tit Worship","Black on Black","Inner Thighs","Bondage Sluts","Not Your Everyday Sex Positions","Tattooed Pornstars","Cum On GirlCock","Double Blowjob","Perfect Body","Thigh Fucking","Blowing Clouds","Shemale Self Facial","Flashing MILFs","Shaking Orgasms","Young MILFs","Mommy Roleplay","Close-Up Ass","Creampie Eating Cuckolds","Handsfree Cumshots","Pulsating Assholes","Thick MILFs","Pretzel Pose","Small Penis Encouragement","Reddit Creators","Native American Women","Feet View","Flexible Fucking","Half Asian","Beautiful Bussy","Triple Penetration","Tight Skirts & Dresses","TS Dildo Riding","JAV Oppai","LoserPorn","Fit Petite","Prostate Milking","Sucking Boobs","Begging for Facials","Interracial submissive cuckolds","Tittenfick","Brown Sluts","Wet Clothing","Forced Bi","Urinal Girls","Double Barrel","British Babes","Lesbian Spit Kisses","Silicone Fantasy","Milking Machines","Wetting","Booty Shorts","Argentina Girls","Cum Filled Panties","Big Tits & Pretty Toes!","Looner","Pregnant Fucking","Dual Tittyfuck","Adult Video Games","Standing Doggy","Girls Rimming Trans","Real Indian Goddesses","Cleavage Cleavage Cleavage","Ruined Female Orgasms","Fashion Models","Cuckquean Captions","Beautiful Navels","Japanese Babes","Engorged Veiny Breasts","Clothed Blowjob","Pillow Humping JOI","Colorful","Fansly Uk","Dark-Skinned Asians","Muscle Girls","Natural Saggy Tits","Cuntboys","Bleached","Gooner Domination","Goddess Worship","Full Back Panties","Eye Contact Blowjob","Latina Creampies","Nurses","Vacuum Pumping","Amputee Obsession","Ebony Backshots","Cold & Snow","PALG (Phat Ass Latina Girls)","Nothing Underneath","Pussy Fingering","Boob Play","Barely Porn","Tails","Premature Ejaculation POV","Queefing","Thick Thighs","Blowjob ASMR","Supine Spitroasting","Girls Wearing Strapons","Urethral Sounding","Her Hair","Reach Around Handjobs","Gamers","TS Tiktok","Black Nails","All About Gags","Girls Peeing/Pissing💦","Public Flashing","Smoking fetish","Solo Armpits","Porn Previews","Desi Cum","Raw Bareback (M/M)","Eyelashes","Nude Women","Bukkake Sluts","Homemade BDSM","Hard Nipples","Femdom Strap On","Finger Her Ass","Masked","Tag Team","Plowgirls","Cum Announcement","BBW Goth Babes","Not Nude","Retrousse Tits (Upward pointing Tits)","Fem Bottoms","Romantic Sex","Full Nelson Sex","Lesbian Foot Worship","Facesitters","Asian Anal","Leather Skirts","Thong Blowjob","Skater Skirts","3some With Tgirls","Trans Fucks Trans","Pantyhose Lovers","Trans POV","Close Up Penetration","No Face","Femdom Spit Play","Prostate Play","Cute BBW","Latina Hotwife","Tongue Out","Self Fucking","Femdom ASMR","Toyjobs","Puke Deepthroating","Blowing Bubbles","Metal Bondage","Catboys","Foreskin","Cum Covered Sucking","Stubble","Braless in Public","Japanese Creampie","Fun Sized Asians","Bi-Fucklick","Outdoor Showcase","OnlyFans FEMDOM","Vintage Porn Upscaled","Micro Bikini","UK Girls","Tail Plug","Femdom Feet","Panties To The Side","Outdoor Sex","Ebony Facials","Chastity Orgasm","Pussy Denial","Bi Teens (18+)","French Girls","Strapon POV","Gym Girls","Girls in Black Nylon","Trans Panties Cum","Tentacle Porn","Shiny","Female Chastity","Halloween","Slow Motion","Horizontal Naturals","Vtuber","Wall Girls","Split Tongues","Porn for Women","Rave Sluts","Unsheathing Toys","Ebony Freaks","ProneJilling","Huge Facials","Marvel Rivals Porn","Goon Captions","Pussy Bounce","Betacuck","HairBrush Dildo","Calvin Klein Girls","Pregnancy","Nip Slips","German Amateurs","DP Cum","Sixty Nine","Ass & Feet","Pink Pussy, Brown Ass","Road Fun","Titfuck Blowjob","Sex & Dance","She Watches","CBT JOI","Lesbian Tongue Kissing","Lying On Her Back Blowjob","Just Clits","Stockings & Heels","Self Facials","Butterfly Labias 🦋","Pantyboys","Cute-Faced Pornstars","MILFs in Lingerie","Windows & Balconies","T4T Couples","BetaCrop","Scissoring Heaven","Ahegao & Feet","Huge Pegging","Reverse Cowgirl POV","Parody Toons","Leashed Women","Stuffed","Filipinas","Straight Hypno","Mesmerism & Mind Control","Utah Baddies","Fit Couples","Tiny Wet Asians","Pussy to Ass","Heal Sluts","Fansly Sluts","Huge Fake Boobs","Feminized Doll","Lost Bet Captions","Knotted","Femdom Cumshots","ButterflyWings","Sportswear","Feet JOI","Soft Suck","Bouncing BBW","Asshole Winking","Fun Buns","Tit Suck Fuck","Petgirls","Beautiful Balls","Werewolf Porn","Vertical Bounce","Indian Celebrity NSFW","Edge Humping","Face & Feet","Mommy Says So","Pronebone Spitroast","MLP (My Little Pony)","Arms Up","Pussy Slip","Ebony Femdom","Titty Flexing","Ball Tugging","Submissive Latina","Striptease Lapdance Porn","Ebony Grip","Trans Handjob Cum","Stomach Bulges","Monster Fuckers","Degradation + Humiliation","Tickling","Women in Uniform","Solo Furries","Futanari On Female","Saddle Vibrator Sex Machines","Upside-Down Face Fuck","New York Nines","Chubby Lovers","Fit Trans","Femdom Cosplay","Long Hair","Quadruple Penetration","Firecrotch | True Gingers","FuFu Clips","WetPlaces","Over 40","Indian Couples","Seductive","Gonzo Porn","Flat Tummies","Tease & Denial","Split Screen Videos","Damsels in Distress","Titty Fuck Toys","Ripped Clothing","Realistic Love Dolls","Squirting Orgasms","Fnaf (Five Night At Freddy's)","Wedgies","New Creators","Cheating Mouth (Captions)","SSBBW Beauties","Grabbing Boobs","Ebony Trans Cum","Glass Dildos","Cuntbusting Hub","Queen of Hearts","Pussy Pump","Wedgie Sluts","BlowPop","Horror Porn","Party Girls","Femcock","Shoplifters","TS Pictures","Big Ass/Small Tits","Thick Booty Transwoman","PrisonGuardDoggy","Public Squirt","Full Bush Mature MILFs","Cum on Armpit","Goth Feet","Pillow Humping","Hairy Armpits","Enby Sluts","Ebony MILFs","Pullout Cumshot","Wristwatch (Woman)","White Toes","Accidental Creampies","Great Juicy Tits","Shiny Clothes","Clothed Twerking","Shy Girls","Korean Celebrity NSFW","Diaper Lovers","Upshorts","Softcore Porn","StandingPOV","Remote Control","Post Orgasm Porn","Giantess Women","Hotpast Captions","Chastity Blowjob","F/M Ballbusting","Goonette","Ebony Pussy","Orgasm Soles","Blowjobs With Tongues Out","2000s Porn","Plugged in Public","Sunbathing","Soles & Holes","Domme Next Door","B-Movie Babes","Panties Down","Beautiful Midgets","Bikini Tanlines","Hairy Facesitting","Breedable","One-Piece Swimsuits","Boudoir","Furry Anal","Funny NSFW","Ebony Hotwives","Sucked While Fucked","Smooth Cuts","Tit Torture","Asian Cuck","ATP (Ass to Pussy)","Boot Lovers","Pretty Toes","Fit And Muscular Legs","Perfect Pussy","Laughing At You","Animated Furries","Female Domination POV","Dark Areolas","Trans BBWs","Bathtime Beauties","Fake Ass","Sexy Soles","Premium Snap Sellers","Just The Tip","V POV","Hard Cut To Sex","Tall Girls","Furry Futa","Vertical Videos","Throat Bulge","Pussy Spanking","Hippie Chicks","Bed Post Riding","Cakegirls 🎂","European Pornstars","CCTV Security Camera","Pig Tails","Innie Pussy Creampies","Ahegao Sex","Leg Wrap","ToiletPOV","Sex Doll Torsos","Hip Movements","Thai Ladyboys","Feet Tickling","Alt Couples","Korean Hotties","Bubbly Creampies","Thirty Plus","Precum Lovers","Trampling","Prejac Challenges","Sweet Hijabis","Fat Ass Anal","Sockjobs","Hips Don't Lie","Trans Bulge","Softdom","M/F KISSING","BetaChip","Electrostimulation","Period Play","Smoking Blowjob","Point of View Cum Swallows","Amateur Lesbian","Shibari Rope Bondage","Double Dildo Fucking","Mom Feet","Fake Lips","Ribcage","Toe Curling","NYLON OBSESSION","Bodywriting","Ebony Goon","Brazil Prime","Trimmed Bush","Bound And Gagged","Trans Missionary","Religious","Car Blowjob","BDSM Dirty Talk","Whale Tails","JAV Trailers","Trans Cosplay","Middle Aged Boobs","Raw Curves","Massage Gun","3D Anal","Indiana Girls","Milfy Melons","Zelda Cosplays","Panty Stuffing","Trans Twerking","Front View Dildo Ride","Erotic Photography","Booty in Jeans","TattedBooty","Piss Fuck","BBW MILFs","Perfect Nails","Silk and Satin","Big Bellies","Ball Stomping","Belly Inflation","Paizuri","1980s Porn","Girls With Bangs","Sapphic Orgy","Bully POV Captions","Artistic","Female Backs","Pierced Girls","Docking","NEW YORK GIRLS ✨","Lesbian Hentai","Nude Beach Freaks","Side fuck","Food Play","Mooning","Visible Panty Lines","Cockrings","Frenulum Blowjobs","Ride to the Side","Makeup Fetish","Cumming On Glasses","Freeballing","Coinslot Assholes","Anal Beads","AsianThroatGoats"];
const API_ORIGIN = 'https://api.redgifs.com'
const PAGE_LIMIT = 100
const SEARCH_PAGE_COUNT = 100
const NICHE_PAGE_COUNT = 30
const MAX_BODY_BYTES = 1024 * 1024
const MAX_TAGS = 3
const TOKEN_TIMEOUT_MS = 5000
const SEARCH_TIMEOUT_MS = 12000
const SEARCH_RETRIES = 1
const TAG_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,39}$/u

function isTimeoutError(error) {
  const text = [error?.name, error?.code, error?.cause?.code, error?.message].filter(Boolean).join(' ')
  return /TimeoutError|AbortError|ETIMEDOUT|ERR_TIMED_OUT|UND_ERR_CONNECT_TIMEOUT|\b(?:timed? ?out|timeout|aborted)\b/i.test(text)
}

function safeNetworkCode(error) {
  const text = [error?.code, error?.cause?.code, error?.message].filter(value => typeof value === 'string').join(' ')
  const match = text.match(/(?:net::)?(ERR_[A-Z0-9_]+)/i)
  return match ? match[1].toUpperCase() : undefined
}

function isRetryableTransportError(error) {
  if (isTimeoutError(error)) return false
  const code = safeNetworkCode(error) || String(error?.code || '').toUpperCase()
  return /^(?:ERR_CONNECTION_RESET|ERR_CONNECTION_CLOSED|ERR_NETWORK_CHANGED|ERR_INTERNET_DISCONNECTED|ECONNRESET|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH)$/.test(code)
}

function transportError(error, phase, timeoutMs) {
  if (isTimeoutError(error)) {
    const seconds = Math.round(timeoutMs / 1000)
    return new Error(`RedGIFs ${phase} timed out after ${seconds} seconds. Check your connection and try again.`)
  }
  const code = safeNetworkCode(error)
  if (code) return new Error(`RedGIFs ${phase} could not connect (${code}). Check your connection and try again.`)
  return new Error(`RedGIFs ${phase} connection failed. Check your connection and try again.`)
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function normalizeTags(value) {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > MAX_TAGS) throw new Error('Choose up to three RedGIFs tags.')
  const tags = []
  const seen = new Set()
  for (const raw of value) {
    if (typeof raw !== 'string') throw new Error('Enter valid RedGIFs tags.')
    const tag = raw.trim().replace(/\s+/g, ' ')
    const key = tag.toLocaleLowerCase('en-US')
    if (!TAG_PATTERN.test(tag)) throw new Error('Enter valid RedGIFs tags.')
    if (!seen.has(key)) { tags.push(tag); seen.add(key) }
  }
  return tags
}

function normalizeSort(value) {
  if (value === undefined || value === null || value === '') return 'trending'
  if (value === 'recent') return 'latest'
  if (value === 'trending' || value === 'top' || value === 'latest') return value
  throw new Error('Choose Trending, Top, or Recent for RedGIFs sorting.')
}

function normalizeCategoryName(value) {
  return typeof value === 'string'
    ? value.normalize('NFKC').toLocaleLowerCase('en-US').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    : ''
}

const categoryByName = new Map(CATEGORY_TITLES.map(title => [normalizeCategoryName(title), title]))

function normalizeCategory(value) {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string') throw new Error('Choose a listed RedGIFs category.')
  const title = categoryByName.get(normalizeCategoryName(value))
  if (!title) throw new Error('Choose a listed RedGIFs category.')
  return title
}

function normalizeUserName(value) {
  if (typeof value !== 'string') return undefined
  const username = value.trim().replace(/^@/, '')
  return /^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,39}$/u.test(username) ? username : undefined
}

function cursorScope(sort, category, tags, source = {}) {
  return JSON.stringify({ sort, category: normalizeCategoryName(category || ''), tags: tags.map(tag => tag.toLocaleLowerCase('en-US')), source })
}

function makeCursor(page, offset, scope) {
  const digest = scope
  return `p${page}o${offset}s${digest}`
}

function parseCursor(value, scope) {
  if (value === undefined || value === null || value === '') return { page: 1, offset: 0 }
  const match = typeof value === 'string' && value.match(/^p([1-9]\d{0,2})o(0|[1-9]\d{0,3})s([a-f0-9]{10})$/)
  if (!match) throw new Error('Invalid RedGIFs page cursor.')
  const expected = scope
  if (match[3] !== expected) throw new Error('RedGIFs page cursor does not match the selected source.')
  return { page: Number(match[1]), offset: Number(match[2]) }
}

function tagSet(gif) {
  const values = Array.isArray(gif?.tags) ? gif.tags : []
  return new Set(values.filter(value => typeof value === 'string').map(value => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US')))
}

function safeGif(gif) {
  if (!gif || typeof gif !== 'object' || typeof gif.id !== 'string' || !/^[a-z0-9-]{1,100}$/i.test(gif.id)) return undefined
  const tags = Array.isArray(gif.tags) ? gif.tags.filter(tag => typeof tag === 'string').map(tag => tag.trim().replace(/\s+/g, ' ').slice(0, 40)).filter(Boolean) : []
  return {
    id: gif.id.toLowerCase(),
    title: tags.slice(0, 8).join(' · ').slice(0, 180) || 'RedGIFs',
    tags,
    username: normalizeUserName(gif.userName || gif.user?.username || gif.user?.name),
    created: Number.isFinite(Number(gif.createDate)) ? Number(gif.createDate) : undefined,
    embed: 'https://www.redgifs.com/ifr/' + gif.id.toLowerCase(),
    link: 'https://www.redgifs.com/watch/' + gif.id.toLowerCase(),
  }
}

function hasMorePages(data, page, gifs) {
  const totalPages = Number(data?.pages ?? data?.total_pages ?? data?.pagination?.pages)
  if (Number.isFinite(totalPages) && totalPages > 0) return page < totalPages
  return gifs.length > 0
}

async function limitedJson(response, limit = MAX_BODY_BYTES) {
  const declaredSize = Number(response.headers?.get?.('content-length'))
  if (Number.isFinite(declaredSize) && declaredSize > limit) {
    await response.body?.cancel?.().catch?.(() => {})
    throw new Error('RedGIFs returned an oversized response.')
  }
  if (!response.body?.getReader) {
    const text = await response.text()
    if (new TextEncoder().encode(text).length > limit) throw new Error('RedGIFs returned an oversized response.')
    try { return JSON.parse(text) } catch { throw new Error('RedGIFs returned an invalid response.') }
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let length = 0
  let text = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > limit) {
        await reader.cancel().catch(() => {})
        throw new Error('RedGIFs returned an oversized response.')
      }
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
    try { return JSON.parse(text) } catch { throw new Error('RedGIFs returned an invalid response.') }
  } finally {
    reader.releaseLock?.()
  }
}

function createRedgifsSlideshow({ fetch, apiResult } = {}) {
  if (typeof fetch !== 'function') throw new TypeError('A RedGIFs transport is required.')
  let accessToken
  let tokenPromise

  async function getToken(force = false) {
    if (force) accessToken = undefined
    if (accessToken) return accessToken
    if (tokenPromise) return tokenPromise
    tokenPromise = (async () => {
      let response
      try {
        response = await fetch(API_ORIGIN + '/v2/auth/temporary', {
          credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
          headers: { Accept: 'application/json', Referer: 'https://www.redgifs.com/', Origin: 'https://www.redgifs.com' },
        })
      } catch (error) { throw transportError(error, 'temporary access token request', TOKEN_TIMEOUT_MS) }
      if (!response.ok) throw new Error('RedGIFs could not provide a temporary access token (HTTP ' + response.status + ').')
      const data = await limitedJson(response, 16384)
      if (typeof data?.token !== 'string' || !data.token || data.token.length > 8192) throw new Error('RedGIFs did not provide a usable temporary access token.')
      accessToken = data.token
      return accessToken
    })().finally(() => { tokenPromise = undefined })
    return tokenPromise
  }

  async function authenticatedFetch(url, referer, refresh = false) {
    const token = await getToken(refresh)
    let response
    for (let attempt = 0; attempt <= SEARCH_RETRIES; attempt++) {
      try {
        response = await fetch(url, {
          credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
          headers: {
            Accept: 'application/json', 'Content-Type': 'application/json',
            Authorization: 'Bearer ' + token,
            Referer: 'https://www.redgifs.com/', Origin: 'https://www.redgifs.com',
            'x-customheader': referer,
          },
        })
        break
      } catch (error) {
        if (attempt < SEARCH_RETRIES && isRetryableTransportError(error)) {
          await delay(250)
          continue
        }
        throw transportError(error, 'search', SEARCH_TIMEOUT_MS)
      }
    }
    if (response.status === 401 && !refresh) {
      if (accessToken === token) accessToken = undefined
      return authenticatedFetch(url, referer, true)
    }
    return response
  }

  const nicheIds = new Map()
  async function resolveNiche(title) {
    const key = normalizeCategoryName(title)
    if (nicheIds.has(key)) return nicheIds.get(key)
    const url = API_ORIGIN + '/v2/niches/search?' + new URLSearchParams({ query: title, count: '100', page: '1' })
    const response = await authenticatedFetch(url, 'https://www.redgifs.com/niches/search?query=' + encodeURIComponent(title))
    if (!response.ok) throw new Error('RedGIFs category lookup is unavailable (HTTP ' + response.status + ').')
    const data = await limitedJson(response)
    if (!Array.isArray(data?.niches)) throw new Error('RedGIFs returned an invalid category list.')
    const match = data.niches.find(niche => normalizeCategoryName(niche?.name) === key
      && typeof niche?.id === 'string' && /^[a-z0-9-]{1,100}$/i.test(niche.id))
    if (!match) throw new Error('This RedGIFs category is no longer available.')
    const id = match.id.toLowerCase()
    nicheIds.set(key, id)
    return id
  }

  async function fetchPage(tags, page, sort, category) {
    let url
    let referer
    let label = 'search'
    if (category) {
      const nicheId = await resolveNiche(category)
      const parameters = new URLSearchParams({ order: sort, page: String(page), count: String(NICHE_PAGE_COUNT) })
      url = API_ORIGIN + '/v2/niches/' + encodeURIComponent(nicheId) + '/gifs?' + parameters.toString()
      referer = 'https://www.redgifs.com/niches/' + encodeURIComponent(nicheId) + '?order=' + encodeURIComponent(sort)
      label = 'category feed'
    } else {
      const parameters = new URLSearchParams({ order: sort, page: String(page), count: String(SEARCH_PAGE_COUNT) })
      if (tags.length) parameters.set('search_text', tags.join('+'))
      url = API_ORIGIN + '/v2/gifs/search?' + parameters.toString()
      referer = 'https://www.redgifs.com/browse?order=' + encodeURIComponent(sort) + '&tags=' + encodeURIComponent(tags.join(','))
    }
    const response = await authenticatedFetch(url, referer)
    if (!response.ok) throw new Error('RedGIFs ' + label + ' is unavailable (HTTP ' + response.status + ').')
    const data = await limitedJson(response)
    if (!Array.isArray(data?.gifs)) throw new Error('RedGIFs returned an invalid search result.')
    return data
  }

  async function fetchUserPage(username, page, sort) {
    const order = sort === 'latest' ? 'new' : sort === 'top' ? 'best' : 'trending'
    const parameters = new URLSearchParams({ order, page: String(page), count: String(NICHE_PAGE_COUNT) })
    const url = API_ORIGIN + '/v2/users/' + encodeURIComponent(username.toLocaleLowerCase('en-US')) + '/search?' + parameters
    const response = await authenticatedFetch(url, 'https://www.redgifs.com/users/' + encodeURIComponent(username))
    if (!response.ok) {
      if (response.status === 404) throw new Error('RedGIFs user “' + username + '” was not found.')
      throw new Error('RedGIFs user feed for “' + username + '” is unavailable (HTTP ' + response.status + ').')
    }
    const data = await limitedJson(response)
    if (!Array.isArray(data?.gifs)) throw new Error('RedGIFs returned an invalid user feed.')
    return data
  }

  async function search({ tags: rawTags, sort: rawSort, category: rawCategory, source: rawSource, users: rawUsers, after } = {}) {
    const tags = normalizeTags(rawTags)
    const sort = normalizeSort(rawSort)
    let source = { type: 'all' }
    if (rawSource && typeof rawSource === 'object' && rawSource.type === 'user') {
      const username = normalizeUserName(rawSource.username)
      if (!username) throw new Error('Choose a valid RedGIFs username.')
      source = { type: 'user', username }
    } else if (rawSource && typeof rawSource === 'object' && rawSource.type === 'followed') {
      if (!Array.isArray(rawUsers)) throw new Error('Choose followed RedGIFs users.')
      const usernames = [...new Map(rawUsers.map(normalizeUserName).filter(Boolean).map(username => [username.toLocaleLowerCase('en-US'), username])).values()].slice(0, 20)
      if (!usernames.length) throw new Error('Follow and enable at least one RedGIFs user first.')
      source = { type: 'followed', usernames }
    }
    const category = source.type === 'all' ? normalizeCategory(rawCategory) : undefined
    const bytes = new TextEncoder().encode(cursorScope(sort, category, tags, source))
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    const scope = Array.from(hash.slice(0, 5), byte => byte.toString(16).padStart(2, '0')).join('')
    const cursor = parseCursor(after, scope)
    const key = 'redgifs-slideshow:' + sort + ':' + normalizeCategoryName(category || '') + ':' + tags.map(tag => tag.toLowerCase()).join(',') + ':' + JSON.stringify(source) + ':' + cursor.page + ':' + cursor.offset
    const load = async () => {
      if (source.type !== 'all') {
        const usernames = source.type === 'user' ? [source.username] : source.usernames
        const pages = await Promise.all(usernames.map(username => fetchUserPage(username, cursor.page, sort)))
        const perUser = pages.map(data => data.gifs.map(safeGif).filter(Boolean))
        const gifs = []
        for (let index = 0; perUser.some(items => items.length > index); index++) {
          for (const items of perUser) if (items[index]) gifs.push(items[index])
        }
        const seen = new Set()
        const unique = gifs.filter(gif => !seen.has(gif.id) && seen.add(gif.id))
        if (sort === 'latest') unique.sort((a, b) => (Number(b.created || b.createDate) || 0) - (Number(a.created || a.createDate) || 0))
        const items = unique.slice(cursor.offset, cursor.offset + 10)
        const nextOffset = cursor.offset + items.length
        const hasMore = unique.length > nextOffset || pages.some((data, i) => hasMorePages(data, cursor.page, perUser[i]))
        return {
          items,
          after: hasMore ? (nextOffset < unique.length ? makeCursor(cursor.page, nextOffset, scope) : makeCursor(cursor.page + 1, 0, scope)) : undefined,
          suggestions: [...new Set(items.flatMap(item => item.tags))].slice(0, 60),
          pageRequests: usernames.length,
        }
      }
      const items = []
      const ids = new Set()
      const suggestions = new Set()
      let page = cursor.page
      let offset = cursor.offset
      let requests = 0
      let next
      while (items.length < 10 && requests < 3 && page <= PAGE_LIMIT) {
        const data = await fetchPage(tags, page, sort, category)
        requests++
        const gifs = data.gifs
        for (const gif of gifs) {
          for (const tag of Array.isArray(gif?.tags) ? gif.tags : []) {
            if (typeof tag === 'string' && TAG_PATTERN.test(tag.trim()) && suggestions.size < 100) suggestions.add(tag.trim())
          }
        }
        let index = offset
        for (; index < gifs.length; index++) {
          const gif = gifs[index]
          const keyTags = tagSet(gif)
          if (tags.length && !tags.some(tag => keyTags.has(tag.toLocaleLowerCase('en-US')))) continue
          const item = safeGif(gif)
          if (!item || ids.has(item.id)) continue
          ids.add(item.id)
          items.push(item)
          if (items.length === 10) break
        }
        if (items.length === 10) {
          next = index + 1 < gifs.length ? makeCursor(page, index + 1, scope)
            : hasMorePages(data, page, gifs) ? makeCursor(page + 1, 0, scope) : undefined
          break
        }
        if (!gifs.length) { next = undefined; break }
        if (page === PAGE_LIMIT) break
        if (!hasMorePages(data, page, gifs)) { next = undefined; break }
        page++
        offset = 0
        next = makeCursor(page, 0, scope)
      }
      return { items, after: next, suggestions: [...suggestions].sort((a, b) => a.localeCompare(b)).slice(0, 60), pageRequests: requests }
    }
    return apiResult ? apiResult(key, 20000, load) : load()
  }

  return { search, categories: () => [...CATEGORY_TITLES] }
}
window.AfterglowAndroidRedgifs = createRedgifsSlideshow;
})();
