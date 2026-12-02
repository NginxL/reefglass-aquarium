'use strict';
// Habitats describe routine activity in this display. Gait describes propulsion;
// two animals using the same part of the reef can still move very differently.
const reefSwimming=(()=>{
  const profiles={
    cruiser:{route:'blue-tang',gait:'tail',pace:1.03},
    grazer:{route:'yellow-tang',gait:'paddle',pace:.88},
    browser:{route:'flame',gait:'paddle',pace:.86},
    wrasse:{route:'flame',gait:'paddle',pace:1.0},
    shelter:{route:'gramma',gait:'tail',pace:.78},
    sculler:{route:'yellow-tang',gait:'ripple',pace:.72},
    shoal:{gait:'tail'}, host:{site:'host',gait:'tail',seconds:7,rest:.38,reach:.074},
    territory:{site:'ledge',gait:'paddle',seconds:9,rest:.45,reach:.074},
    hover:{site:'ledge',gait:'tail',seconds:12,rest:.65,reach:.045},
    perch:{site:'ledge',gait:'tail',seconds:18,rest:.82,reach:.047},
    ambush:{site:'ledge',gait:'fan',seconds:22,rest:.85,reach:.035},
    sift:{site:'sand',gait:'paddle',seconds:8,rest:.35,reach:.077},
    watch:{site:'sand',gait:'tail',seconds:15,rest:.78,reach:.029},
    jaw:{site:'sand',gait:'paddle'}, garden:{site:'sand',gait:'anchored'},
    hitch:{site:'ledge',gait:'dorsal',seconds:17,rest:.77,reach:.027},
    pipe:{site:'ledge',gait:'dorsal',seconds:10,rest:.39,reach:.045},
    stalk:{site:'ledge',gait:'fan',seconds:17,rest:.45,reach:.091},
    moray:{site:'den',gait:'wave',seconds:20,rest:.48,reach:.119},
    grouper:{site:'den',gait:'tail',seconds:19,rest:.64,reach:.14}
  };
  const genera={
    cruiser:'Caesio Kuhlia Lutjanus Naso Pentapodus Plectorhinchus Plectorhynchus Selene',
    grazer:'Acanthurus Cetoscarus Ctenochaetus Paracanthurus Siganus Zebrasoma',
    browser:'Apolemichthys Centropyge Chaetodontoplus Chelmon Coradion Forcipiger Genicanthus Hemitaurichthys Heniochus Holacanthus Paracentropyge Pomacanthus Prognathodes Pygoplites',
    wrasse:'Anampses Bodianus Cheilinus Choerodon Cirrhilabrus Coris Epibulus Halichoeres Hologymnosus Labroides Larabicus Macropharyngodon Novaculoides Paracheilinus Pseudocheilinops Pseudocheilinus Pseudodax Pseudojuloides Thalassoma Wetmorella',
    shelter:'Assessor Belonepterygion Calloplesiops Cypho Gramma Heteropriacanthus Liopropoma Manonichthys Myripristis Neoniphon Ogilbyina Paraplesiops Pictichromis Pseudochromis Pseudoplesiops Sargocentron',
    grouper:'Cephalopholis Chromileptes Grammistes Plectropomus Pogonoperca Serranus Variola',
    sculler:'Acreichthys Canthigaster Lactoria Melichthys Ostracion Paraluterus Pervagor Tetrosomus Xanthichthys',
    shoal:'Abudefduf Acanthochromis Amblyglyphidodon Anomalops Azurina Chromis Luzonichthys Mirolabrichthys Nemanthias Neopomacentrus Odontanthias Pseudanthias Pycnochromis Pyronotanthias',
    host:'Amphiprion',territory:'Amblypomacentrus Chrysiptera Dascyllus Hypsypops Microspathodon Neoglyphidodon Pomacentrus',
    hover:'Apogon Apogonichthyoides Cheilodipterus Cleidopus Coryphopterus Eques Foa Fowleria Hoplolatilus Hoplolatius Meiacanthus Nemateleotris Ostorhinchus Pareques Parioglossus Pristiapogon Pterapogon Ptereleotris Serranocirrhitus Sphaeramia Trimma Zoramia',
    perch:'Acanthemblemaria Amblycirrhites Amblycirrhitus Blenniella Caracanthus Cirrhitichthys Cirrhitops Cirripectes Crossosalarias Cyprinocirrhites Diademichthys Ecsenius Ekemblemaria Elacatinus Eviota Exallias Gobiodon Hypsoblennius Lythrypnus Neocirrhites Omobranchus Ophioblennius Oxycirrhites Paracirrhites Paragobiodon Paragobius Plectranthias Priolepis Salarias Scartella Tigrigobius',
    ambush:'Amblyapistus Antennarius Bothus Histrio Ogcocephalus Rhinopias Taenianotus',
    sift:'Amblygobius Dactylopus Eurypegasus Istigobius Koumansetta Parupeneus Pegasus Phetusus Signigobius Synchiropus Valencienna Valenciennea',
    watch:'Amblyeleotris Cryptocentrus Ctenogobiops Gobiopsis Gunnellichthys Lotilia Stonogobiops',
    jaw:'Opistognathus',garden:'Heteroconger',hitch:'Hippocampus',pipe:'Aeoliscus Doryrhamphus Dunckerocampus',
    stalk:'Dendrochirus Pterois',moray:'Congrogadus Echidna Enchelycore Gymnomuraena Gymnothorax Pseudechidna Rhinomuraena'
  };
  const lookup=new Map();
  for(const [habit,names] of Object.entries(genera))for(const name of names.split(' '))lookup.set(name,habit);
  // Midwater blennies, adult planktivorous angels and the bottom-resting
  // flatfish are examples where a broad group alone gives a poor fit.
  const exceptions={'Ecsenius midas':'shoal','Paracanthurus hepatus':'cruiser','Bothus lunatus':'flat',
    'Ogcocephalus corniger':'flat','Genicanthus bellus':'shoal','Genicanthus melanospilos':'shoal',
    'Genicanthus lamarck':'shoal','Genicanthus watanabei':'shoal','Genicanthus semifasciatus':'shoal'};
  profiles.flat={...profiles.ambush,site:'sand'};
  for(const [id,value] of Object.entries(profiles))value.id=id;
  // Trace the centre of each coil from snout to tail in portrait coordinates
  // (y is in image widths). Total length also sets the apparent coiled span.
  const upperTail=[[.98,.09],[.69,.08],[.42,.16],[.18,.16],[.07,.07],[.10,-.07],[.24,-.16],[.42,-.18],[.67,-.13]];
  const lowerTail=[[.98,.015],[.74,.02],[.52,.00],[.34,-.11],[.19,-.13],[.075,-.06],[.06,.07],[.17,.16],[.43,.22]];
  const longSnout=[[.99,-.14],[.75,-.09],[.58,.04],[.37,.12],[.16,.09],[.06,-.02],[.1,-.12],[.22,-.15],[.38,-.08]];
  const snake=[[.99,-.015],[.82,-.035],[.63,.05],[.50,.12],[.40,.065],[.45,-.10],[.38,-.145],[.19,-.13],[.055,-.06],[.045,.10]];
  const ribbon=[[.99,-.23],[.79,-.13],[.62,-.03],[.47,.015],[.31,-.04],[.17,-.03],[.06,.055],[.075,.15],[.25,.20],[.52,.23]];
  return latin=>{
    const profile=profiles[exceptions[latin]??lookup.get(latin.split(' ')[0])];
    if(profile.id!=='moray')return profile;
    const guide=/^(Echidna|Congrogadus) /.test(latin)?upperTail:latin.startsWith('Enchelycore ')?longSnout:
      latin.startsWith('Pseudechidna ')?snake:latin.startsWith('Rhinomuraena ')?ribbon:lowerTail;
    let length=0;
    const spine=guide.map(([x,y],i)=>{
      if(i)length+=Math.hypot(x-guide[i-1][0],y-guide[i-1][1]);
      return {x,y,along:length};
    });
    return {...profile,spine,span:1/length};
  };
})();
if(typeof module!=='undefined')module.exports=reefSwimming;
