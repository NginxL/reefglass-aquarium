'use strict';
const foodRecords=typeof module==='undefined'?documentedPrey:require('./diets.js');

// Husbandry accounts describe these predators taking live aquarium tankmates.
// Size ratios screen possible encounters; they are simulation estimates.
const largeMouth=new Set(['Antennarius','Antennatus','Histrio','Abantennarius']);
const fishHunters=new Set(['Cephalopholis','Epinephelus','Plectropomus','Cromileptes','Variola',
  'Grammistes','Pterois','Dendrochirus','Scorpaenopsis','Rhinopias','Taenianotus','Calloplesiops',
  'Gymnothorax','Enchelycore','Rhinomuraena','Pseudechidna']);
const smallShrimpHunters=new Set(['Neocirrhites','Oxycirrhites','Cirrhitichthys','Amblycirrhitus','Paracirrhites']);
function preyGroup(animal){
  if(animal.family)return 'fish';
  if(animal.motion==='shrimp')return 'shrimp';
  if(animal.motion==='scuttle')return animal.name.toLowerCase().includes('lobster')?'lobster':'crab';
  if(animal.motion==='star')return 'star';
  if(animal.motion==='worm')return 'worm';
  if(animal.motion==='clam')return 'clam';
  if(animal.measure==='test')return 'urchin';
  if(animal.measure==='shell')return 'snail';
  return '';
}
function predationPossible(pred,prey,predSize,preySize){
  const genus=pred.latin.split(' ')[0],group=preyGroup(prey);
  if(pred.latin==='Hymenocera elegans' && /^(Fromia|Linckia) /.test(prey.latin))return true;
  if(['Stichodactyla haddoni','Stichodactyla gigantea','Condylactis gigantea'].includes(pred.latin) && group==='fish'){
    const host=pred.latin!=='Condylactis gigantea' && /^(Amphiprion|Premnas) /.test(prey.latin);
    return !host && preySize<=predSize;
  }
  const ratio=preySize/predSize;
  if(largeMouth.has(genus) && ['fish','shrimp'].includes(group))return ratio<=1;
  if(fishHunters.has(genus) && ['fish','shrimp'].includes(group))return ratio<=.52;
  if(smallShrimpHunters.has(genus) && group==='shrimp')return ratio<=.60;
  if(genus==='Echidna' && ['fish','shrimp','crab'].includes(group))return ratio<=.28;
  if(['Halichoeres chrysus','Halichoeres melanurus'].includes(pred.latin) && ['worm','shrimp'].includes(group))return ratio<=.65;
  return !!foodRecords[pred.latin]?.includes(group) && ratio<=(group==='fish'?.42:.35);
}
function findPredationWarnings(newcomer,residents){
  const byPredator=new Map();
  function compare(pred,prey){
    const now=predationPossible(pred.animal,prey.animal,pred.cm,prey.cm);
    if(!now && !predationPossible(pred.animal,prey.animal,pred.animal.cm,prey.animal.cm))return;
    const key=pred.animal.name+(now?' could eat ':' could grow large enough to eat ');
    if(!byPredator.has(key))byPredator.set(key,new Set());
    byPredator.get(key).add(prey.animal.name);
  }
  for(const resident of residents){
    compare(newcomer,resident);
    compare(resident,newcomer);
  }
  return [...byPredator].map(([who,prey])=>who+[...prey].join(', ')+'.');
}
if(typeof module!=='undefined')module.exports=findPredationWarnings;
