/* Dish library: how each dish arrives and whether it is heated. Shared by reheat-guide-generator.html and buffet-planogram.html. */
(function(root){
// Reheat library. section: heat | assemble | ready.  ok:false = draft, not chef approved.
// keys are matched against the menu item name (longest match wins).
const LIBRARY = [

  // ===== Core delivery menu (Dec 2026 PnS Delivery Menu) =====
  // Platters
  {keys:["deviled egg"], section:"ready", ok:true, dir:"Keep chilled until serving."},
  {keys:["chips and dip"], section:"ready", ok:true, dir:"Remove the lids and set out. Keep the dips chilled until serving."},
  {keys:["fruit and cheese"], section:"ready", ok:true, dir:"Remove the lid and set out 15 to 20 minutes before serving so the cheese softens."},
  {keys:["crudite","crudites"], section:"ready", ok:true, dir:"Keep chilled. Set out with the green goddess vinaigrette."},
  {keys:["antipasti"], section:"ready", ok:true, dir:"Remove the lid and set out."},
  {keys:["tenderloin mini","tenderloin slider"], section:"ready", ok:true, dir:"Arrives ready to serve. Keep chilled, then remove the lid and set out."},
  {keys:["slider","mini sandwich"], section:"assemble", ok:true, dir:"Just before serving, toast the buns, add the meat, then top with the garnish or sauce."},
  {keys:["chilled shrimp","shrimp cocktail"], section:"ready", ok:true, dir:(d)=>"Keep chilled until serving. Set out with the "+(/remoulade/i.test(d)?"cocktail sauce and remoulade":"cocktail sauce")+"."},
  {keys:["grazers","trail mix","snack mix"], section:"ready", ok:true, dir:"Open and set out."},
  {keys:["tea sandwich","finger sandwich"], section:"ready", ok:true, dir:"Keep chilled until serving."},
  {keys:["cupcake"], section:"ready", ok:true, dir:"Serve at room temperature."},
  {keys:["honey smoked salmon","smoked salmon display","smoked salmon platter"], section:"ready", ok:true, dir:"Keep chilled. Set out with the cream cheese, garnishes and bagel chips."},
  // Breakfast
  {keys:["pastries","croissant","morning bread"], section:"ready", ok:true, dir:"Serve at room temperature. To warm croissants, heat 3 to 5 minutes."},
  {keys:["bread pudding"], section:"heat", ok:false, dir:"Remove the lid and heat 10 to 15 minutes, until warm through. Drizzle with the maple just before serving."},
  {keys:["quiche"], section:"heat", ok:false, dir:"Remove the lid and heat 15 to 20 minutes, until hot in the center. Rest 5 minutes before slicing."},
  {keys:["frittata","strata","egg bake"], section:"heat", ok:false, dir:"Heat with the foil lid on 15 to 20 minutes, until hot in the center."},
  {keys:["bagel"], section:"ready", ok:true, dir:"Serve at room temperature with the cream cheese."},
  {keys:["fruit salad"], section:"ready", ok:true, dir:"Keep chilled until serving."},
  {keys:["fruit display","fruit platter","fruit tray"], section:"ready", ok:true, dir:(d)=>"Keep chilled until serving."+(/yogurt/i.test(d)?" Set out with the honey yogurt.":"")},
  {keys:["parfait"], section:"ready", ok:true, dir:"Keep chilled until serving."},
  {keys:["crumb cake","coffee cake","muffin","scone","danish"], section:"ready", ok:true, dir:"Serve at room temperature."},
  {keys:["bacon","sausage","breakfast meat","canadian bacon"], section:"heat", ok:false, dir:"Remove the lid and heat 8 to 10 minutes, until hot."},
  {keys:["avocado toast"], section:"assemble", ok:true, dir:"Just before serving, spread the avocado on the toasts and add the toppings."},
  {keys:["smashed potato"], section:"heat", ok:false, dir:"Remove the lid and heat 12 to 15 minutes, until the edges crisp again."},
  {keys:["smoked salmon toast"], section:"assemble", ok:true, dir:"Just before serving, spread the lemon herb cream cheese on the ciabatta, then top with smoked salmon, pickled onion, capers and dill."},
  {keys:["breakfast sandwich"], section:"heat", ok:false, dir:"Heat with the foil lid on 10 to 12 minutes, until warmed through and the cheese melts."},
  // Boxed lunch and buffet
  {keys:["sandwich","wrap","turkey and provolone","slow roast beef","ham and swiss","green goddess crunch"], section:"ready", ok:true, dir:"Keep chilled until serving."},
  {keys:["tuna salad","chicken salad","egg salad"], section:"ready", ok:true, dir:"Keep chilled until serving."},
  {keys:["caesar","caesar salad","greek salad","cobb","cobb salad","garden salad","winter greens"], section:"ready", ok:true, dir:"Keep cold. Toss with the dressing just before serving, or serve it on the side."},
  {keys:["pasta salad","fusilli","potato salad","two potato","watermelon feta","tomato watermelon"], section:"ready", ok:true, dir:"Keep chilled until serving."},
  // Hot entrees
  {keys:["frenched chicken","pan roasted chicken"], section:"heat", ok:false, dir:"Heat with the foil lid on 20 to 25 minutes, until 165°F. If the mornay came on the side, warm it gently in a saucepan and spoon it over before serving."},
  {keys:["romesco"], section:"heat", ok:false, dir:"If the romesco came on the side, spoon it over first. Heat with the foil lid on 20 to 25 minutes, until 165°F."},
  {keys:["meatloaf"], section:"heat", ok:false, dir:"If the chipotle BBQ came on the side, spoon it over first. Heat with the foil lid on 25 to 30 minutes, until 165°F. Remove the lid for the last 5 minutes."},
  {keys:["chile verde","chili verde","carnitas","pulled pork"], section:"heat", ok:false, dir:"Heat with the foil lid on 25 to 30 minutes, stirring halfway, until 165°F."},
  {keys:["roast salmon","roasted salmon"], section:"heat", ok:false, dir:(d)=>"Heat at 375°F with the foil lid on for 12 to 16 minutes, until 145°F."+(/crunch|coconut/i.test(d)?" Sprinkle the coconut chile crunch over after heating.":"")+(/relish/i.test(d)?" Serve the relish cold.":"")},
  {keys:["hearts of palm cake","palm cake"], section:"heat", ok:false, dir:(d)=>"Remove the lid and heat 12 to 15 minutes, until hot."+(/coulis/i.test(d)?" Serve the red pepper coulis on the side.":"")},
  {keys:["risotto cake"], section:"heat", ok:false, dir:"Remove the lid and heat 12 to 15 minutes, until hot."},
  // Sides
  {keys:["fingerling","basted red potato","roasted potato","red potato"], section:"heat", ok:true, dir:"Remove the lid and heat 15 to 20 minutes, stirring halfway."},
  {keys:["cheddar and chive potato","scalloped","au gratin","potatoes gratin"], section:"heat", ok:false, dir:"Heat with the foil lid on 20 to 25 minutes, until 165°F. Remove the lid for the last 5 minutes."},
  {keys:["cilantro rice","rice"], section:"heat", ok:true, dir:"Heat with the foil lid on 15 to 20 minutes, stirring halfway, until 165°F."},
  {keys:["couscous"], section:"heat", ok:false, dir:"Heat with the foil lid on 10 to 15 minutes, fluffing with a fork halfway. Also good at room temperature."},
  {keys:["fire roasted vegetable","roasted vegetable","grilled vegetable"], section:"heat", ok:true, dir:"Remove the lid and heat 15 to 20 minutes, stirring halfway."},
  {keys:["mushroom and onion","mushrooms and onion"], section:"heat", ok:true, dir:"Remove the lid and heat 12 to 15 minutes, stirring halfway."},
  {keys:["broccoli","broccolini","asparagus","haricot vert","snap pea"], section:"heat", ok:true, dir:"Remove the lid and heat 10 to 15 minutes, tossing halfway."},
  {keys:["artisan bread","bread and butter"], section:"heat", ok:true, dir:"Warm in the oven 8 to 10 minutes. Set out the butter to soften."},
  // Hors d'oeuvres
  {keys:["shrimp and grit","shrimp and grits"], section:"heat", ok:false, dir:(d)=>"Remove the lid and heat the grit cakes 10 to 12 minutes, until hot."+(/gravy/i.test(d)?" If the Creole gravy came on the side, warm it in a saucepan.":"")+" Just before serving, top each cake with "+(/gravy/i.test(d)?"gravy and ":"")+"a shrimp."},
  {keys:["salmon cake","fish cake","cod cake","shrimp cake"], section:"heat", ok:false, dir:(d)=>"Remove the lid and heat 10 to 12 minutes, until hot."+sauceSide(d)},
  {keys:["black bean cake"], section:"heat", ok:false, dir:"Remove the lid and heat 10 to 12 minutes, until hot. Top with the vegan sour cream just before serving."},
  {keys:["black and bleu meatball","black and blue meatball"], section:"heat", ok:false, dir:"If the BBQ sauce came on the side, spoon it over first. Heat with the foil lid on 15 to 18 minutes, until 165°F."},
  {keys:["chicken and ricotta meatball","ricotta meatball"], section:"heat", ok:false, dir:"Heat with the foil lid on 15 to 18 minutes, until 165°F. Top each with the herbed ricotta and tomato jam before serving."},
  {keys:["lobster roll"], section:"assemble", ok:true, dir:"Keep the lobster mix chilled. Just before serving, toast the buns, add the lobster mix and top with the garnish."},
  {keys:["smoked salmon"], section:"assemble", ok:true, dir:(d)=>/cracker/i.test(d)?"Keep chilled. Just before serving, set out the crackers and top each with smoked salmon, a dot of charred lemon aioli and the tarragon pistou.":"Keep chilled. Just before serving, set out the bases and top each with smoked salmon and the garnishes."},
  {keys:["sunset shrimp"], section:"ready", ok:true, dir:"Arrives ready to serve. Keep chilled, then remove the lid and set out."},
  // Desserts and add-ons
  {keys:["pie in a jar"], section:"ready", ok:true, dir:"Keep refrigerated. Serve chilled."},
  {keys:["cookie","cookie sandwich","brownie","blondie","lemon bar"], section:"ready", ok:true, dir:"Serve at room temperature."},
  {keys:["cobbler"], section:"heat", ok:false, dir:"Remove the lid and warm 10 to 12 minutes, until warmed through. Also good at room temperature."},
  {keys:["chilled peach","chilled watermelon","gazpacho","chilled soup"], section:"ready", ok:true, dir:"Keep chilled. Stir before serving."},
  {keys:["soup","bisque","chowder","potato leek"], section:"heat", ok:false, dir:"Warm in a saucepan over medium-low heat, stirring often, until steaming hot."},
  {keys:["chips","popcorn","pretzel"], section:"ready", ok:true, dir:"Open and serve."},
  // Hors d'oeuvres, heat
  {keys:["arancini"], section:"heat", ok:true, dir:"Remove the lid and heat 12 to 15 minutes. If the balsamic reduction came on the side, drizzle it over after heating."},
  {keys:["chicken wellington"], section:"heat", ok:true, dir:"Remove the lid and heat 12 to 15 minutes, until golden and crisp. Serve the charred lemon aioli chilled on the side."},
  {keys:["beef wellington"], section:"heat", ok:false, dir:"Remove the lid and heat 10 to 12 minutes, just until the pastry is golden, so the beef stays pink."},
  {keys:["swanky frank","pigs in a blanket"], section:"heat", ok:true, dir:"Remove the lid and heat 10 to 12 minutes, until golden."},
  {keys:["strudel"], section:"heat", ok:false, dir:"Remove the lid and heat 12 to 15 minutes, until golden and crisp."},
  {keys:["crab cake"], section:"heat", ok:true, dir:(d)=>"Remove the lid and heat 10 to 12 minutes, until hot."+(sauceSide(d)||" Serve the sauce chilled on the side.")},
  {keys:["twice baked"], section:"heat", ok:false, dir:"Remove the lid and heat 12 to 15 minutes. Top with the chive sour cream after heating."},
  {keys:["bacon wrapped meatball"], section:"heat", ok:false, dir:"If the gravy came on the side, pour it over first. Heat with the foil lid on 15 to 18 minutes, until 165°F."},
  {keys:["meatball"], section:"heat", ok:false, dir:"If a sauce came on the side, spoon it over first. Heat with the foil lid on 15 to 18 minutes, until 165°F."},
  {keys:["brie"], section:"heat", ok:false, dir:"Remove the lid and heat whole, 20 to 25 minutes, until the pastry is golden. Rest 10 minutes before cutting. Serve the relish, crackers and crostini on the side."},
  {keys:["mac and cheese cup","mac cheese cup"], section:"heat", ok:true, dir:"Remove the lid and heat 12 to 15 minutes."},
  {keys:["crab dip","spinach dip","spinach and artichoke dip"], section:"ready", ok:true, dir:"Serve chilled, or warm if you like: heat with the foil lid on 15 to 20 minutes, stirring halfway."},
  {keys:["artichoke dip"], section:"ready", ok:true, dir:"Serve chilled, or warm if you like: heat with the foil lid on 15 to 20 minutes, stirring halfway."},
  // Hors d'oeuvres, assembly
  {keys:["bruschetta"], section:"assemble", ok:true, dir:"Set out the crostini. Top with butternut squash and toasted walnuts, sprinkle with smoked bleu cheese and finish with a drizzle of balsamic."},
  {keys:["tenderloin crostini","tenderloin toast"], section:"assemble", ok:true, dir:"Spread tomato marmalade on each crostini, then top with sliced beef tenderloin and grilled asparagus."},
  {keys:["pear and goat cheese","pear crostini"], section:"assemble", ok:true, dir:"Spread goat cheese on each crostini, top with pear and sprinkle with pistachios."},
  {keys:["seared ahi","ahi tuna","tuna wonton","ahi"], section:"assemble", ok:false, dir:(desc)=>{
    const base=/cucumber/i.test(desc)?"cucumber coins":/wonton/i.test(desc)?"wonton crisps":"bases";
    const extras=[/slaw/i.test(desc)?"the micro slaw":"",/wasabi/i.test(desc)?"a dot of wasabi sauce":""].filter(Boolean).join(" and ");
    return "Keep chilled. Just before serving, set out the "+base+" and top each with a slice of ahi"+(extras?", then "+extras:"")+"."; }},
  // Ready to serve
  {keys:["shrimp shooter"], section:"ready", ok:true, dir:"Keep upright and chilled until serving."},
  {keys:["shrimp platter","grilled shrimp","shrimp display","shrimp cocktail"], section:"ready", ok:true, dir:"Keep chilled until serving. Set out with the cocktail sauce and lemon."},
  {keys:["cheese board","cheese display"], section:"ready", ok:true, dir:"Best after 15 to 20 minutes at room temperature."},
  {keys:["charcuterie"], section:"ready", ok:true, dir:"Remove the lid and set out."},
  {keys:["antipasto"], section:"ready", ok:true, dir:"Remove the lid and set out."},
  {keys:["crostini display"], section:"ready", ok:true, dir:"Remove the lid and set out."},
  {keys:["vegetable skewer","flank steak skewer","satay","skewer"], section:"ready", ok:true, dir:"Serve chilled or at room temperature."},
  // Holiday / Thanksgiving, heat
  {keys:["dressing","stuffing"], section:"heat", ok:true, dir:"Heat on the middle rack with the foil lid on for 30 minutes. Remove the lid for the last 10 minutes to crisp the top."},
  {keys:["turkey breast","sliced turkey"], section:"heat", ok:true, dir:"Heat with the foil lid on 15 to 20 minutes, until 165°F."},
  {keys:["dark meat"], section:"heat", ok:false, dir:"Heat with the foil lid on 15 to 20 minutes, until 165°F."},
  {keys:["whole roast turkey","whole turkey"], section:"heat", ok:false, dir:"Take out of the fridge 45 minutes ahead. Add 1/2 cup stock or water to the pan, put the foil lid on and heat at 325°F for 1 1/2 to 2 hours, until 165°F in the thickest part of the thigh. Rest 15 minutes before carving."},
  {keys:["prime rib"], section:"heat", ok:false, dir:"Warm through, do not cook. Add a splash of au jus, put the foil lid on and heat at 250°F for 20 to 30 minutes, just until warm in the center. Warm the rest of the au jus in a saucepan. Serve the horseradish cream cold."},
  {keys:["ham"], section:"heat", ok:true, dir:"Heat with the foil lid on 15 to 18 minutes. Remove the lid for the last 3 to 5 minutes to warm the glaze."},
  {keys:["green bean"], section:"heat", ok:true, dir:"Remove the lid and heat 20 to 25 minutes until heated through."},
  {keys:["whipped","mashed potato"], section:"heat", ok:true, dir:"Remove the lid and heat 12 to 16 minutes, stirring halfway, until 165°F."},
  {keys:["gravy","au jus"], section:"heat", ok:true, dir:"Warm in a saucepan over low heat 5 to 7 minutes, stirring."},
  {keys:["focaccia","dinner roll","rolls"], section:"heat", ok:true, dir:"Warm in the oven 10 to 15 minutes. Set out the butter to soften."},
  {keys:["short rib"], section:"heat", ok:false, dir:"If the jus came on the side, pour it over first. Heat with the foil lid on 25 to 30 minutes, until 165°F. Spoon the jus over before serving."},
  {keys:["salmon"], section:"heat", ok:true, dir:(d)=>"Heat at 375°F with the foil lid on for 12 to 16 minutes, until 145°F."+(/relish/i.test(d)?" Serve the relish cold.":"")},
  {keys:["rollatini"], section:"heat", ok:false, dir:"Heat with the foil lid on 25 to 30 minutes, until 165°F. Remove the lid for the last 5 minutes."},
  {keys:["root vegetable"], section:"heat", ok:true, dir:"Remove the lid and heat 15 to 20 minutes, stirring halfway."},
  {keys:["yam","sweet potato"], section:"heat", ok:false, dir:"Heat with the foil lid on 15 to 20 minutes. Remove the lid for the last 5 minutes to toast the top, watching closely."},
  {keys:["brussels sprout"], section:"heat", ok:false, dir:"Remove the lid and heat 12 to 15 minutes, tossing halfway."},
  {keys:["mac and cheese","macaroni"], section:"heat", ok:false, dir:"Heat with the foil lid on 20 minutes. Remove the lid for the last 5 to 10 minutes to crisp the top."},
  {keys:["acorn squash"], section:"heat", ok:false, dir:"Heat cut side up with the foil lid on 15 to 20 minutes. Remove the lid for the last 5 minutes and spoon the butter over."},
  // Holiday, cold
  {keys:["squash salad"], section:"ready", ok:true, dir:"No heating. Keep cold. Toss with the vinaigrette just before serving, or serve it on the side."},
  {keys:["salad"], section:"ready", ok:true, dir:"Keep cold. Toss with the dressing just before serving, or serve it on the side."},
  {keys:["relish","cranberry"], section:"ready", ok:true, dir:"Serve chilled or at room temperature."},
  {keys:["pot pie"], section:"heat", ok:false, dir:"Heat with the foil lid on 30 to 35 minutes, until 165°F. Remove the lid for the last 10 minutes to brown the crust."},
  {keys:["pie","cheesecake"], section:"ready", ok:true, dir:"Keep refrigerated. Serve chilled."}
];

const SECTIONS = {
  heat:{title:"Heat and Serve", note:"Oven 350°F · 165°F internal", intro:"Heat right in the foil pans they arrive in. Remove any labels first. Each item says whether to keep the foil lid on or take it off. Oven at 350°F unless noted. Oven times may vary."},
  assemble:{title:"Quick Assembly", note:"Within 30 min of serving", intro:""},
  ready:{title:"Ready to Serve", note:"Remove lids & set out", intro:""}
};
const SKIP = /\bsodas?\b|\bwater\b|coffee|decaf|\bjuices?\b|\btea\b(?! sandwich)|lemonade|beverage|inclusion|plastic ?ware|plates|napkin|disposable|delivery|serving equipment|staff|server|bartender|chafing|rental|linen|setup fee/i;

const norm = (s)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/&/g," and ").replace(/['’]/g,"").replace(/[^a-z0-9 ]+/g," ").replace(/\s+/g," ").trim();

function lookup(name){
  const n = " "+norm(name)+" ";
  let best=null, len=0;
  for(const e of LIBRARY){ for(const k of e.keys){ const kk=norm(k);
    const re = new RegExp("\\b"+kk.replace(/ /g,"(?:e?s)? ")+"(?:e?s)?\\b");
    if(re.test(n) && kk.length>len){best=e;len=kk.length;} } }
  return best;
}
// Rules drawn from the library, used when an item has no saved directions.
// Checked in order against the item name plus its BEO description line. First match wins.
const RULES = [
  {why:"Crostini or toast: assembled on site like the bruschetta and tenderloin crostini", re:/crostini|bruschetta|\btoasts?\b|crostata/, section:"assemble",
   dir:(n,d)=>"Set out the crostini and add the toppings just before serving."},
  {why:"Raw, seared or cured fish served cold: assembled chilled, like the seared ahi", re:/ahi|tuna|poke|crudo|sashimi|carpaccio|smoked salmon|lox|gravlax|ceviche/, section:"assemble",
   dir:()=>"Keep chilled. Just before serving, set out the bases and top each with the fish and garnishes."},
  {why:"Boards and displays: set out like the cheese and charcuterie", re:/\bboard\b|display|platter|grazing|crudit|antipasto|charcuterie/, section:"ready",
   dir:()=>"Remove the lid and set out. Keep chilled until close to serving."},
  {why:"Chilled bites: served cold like the shrimp and skewers", re:/shooter|tartare|sushi|deviled|caprese|skewer|satay|spoon|chilled|\bcold\b|wrap\b|pinwheel|finger sandwich|tea sandwich/, section:"ready",
   dir:()=>"Keep chilled until serving."},
  {why:"Salads: kept cold, dressing at the last minute", re:/salad|slaw|greens/, section:"ready",
   dir:(n,d)=>/vinaigrette|dressing/i.test(d)?"Keep cold. Toss with the dressing just before serving, or serve it on the side.":"Keep cold until serving."},
  {why:"Savory cakes: heated uncovered, like the crab cakes and black bean cakes", re:/(crab|bean|fish|salmon|palm|risotto|potato|corn|zucchini|rice|quinoa|veggie|vegetable|lentil|cod|shrimp|grit|grits|polenta|arepa|hash) cakes?/, section:"heat",
   dir:(n,d)=>"Remove the lid and heat 10 to 15 minutes, until hot."+sauceSide(d)},
  {why:"Breakfast baked goods: served at room temperature, like the muffins and crumb cake", re:/muffin|scone|danish|bagel|coffee cake|crumb cake|loaf|morning bread|cinnamon roll|biscotti/, section:"ready",
   dir:()=>"Serve at room temperature."},
  {why:"Egg dishes: heated until hot in the center, like the quiche and frittata", re:/quiche|frittata|strata|egg bake|egg casserole|scramble/, section:"heat",
   dir:()=>"Heat with the foil lid on 15 to 20 minutes, until hot in the center."},
  {why:"Desserts: served chilled like the pie", re:/\bpie\b|cake|tart\b|tartlet|brownie|cookie|mousse|cheesecake|truffle|macaron|cupcake|dessert|parfait|pudding/, section:"ready",
   dir:()=>"Keep refrigerated. Serve chilled or at room temperature."},
  {why:"Green vegetables: uncovered, no foil, per Chef Kati", re:/green bean|haricot|broccol|asparagus|brussels|zucchini|snap pea|spinach|kale|greens/, section:"heat",
   dir:()=>"Remove the lid and heat 15 to 20 minutes, tossing halfway."},
  {why:"Pastry bites: uncovered so the pastry stays crisp, like the Wellington and strudel", re:/pastry|puff|phyllo|filo|wellington|strudel|empanada|turnover|spanakopita|blanket|croissant|galette|tartlet|vol au vent/, section:"heat",
   dir:(n,d)=>"Remove the lid and heat 12 to 15 minutes, until golden and crisp."+sauceSide(d)},
  {why:"Crispy bites: uncovered, like the arancini and crab cakes", re:/arancini|croquette|fritter|crab cake|coconut|cake bites|spring roll|egg roll|wonton|tempura|fried|crispy|tots?\b|bites?\b|popper|slider/, section:"heat",
   dir:(n,d)=>"Remove the lid and heat 10 to 15 minutes, until hot and crisp."+sauceSide(d)},
  {why:"Sauced or braised: covered so it doesn't dry out, like the meatballs and short rib", re:/meatball|braise|short rib|stew|ragu|ragout|bolognese|curry|marsala|piccata|masala|chili\b|pot roast|in (a |its )?(sauce|gravy|jus)|glazed|bbq|barbecue|teriyaki/, section:"heat",
   dir:()=>"If the sauce came on the side, spoon it over first. Heat with the foil lid on 20 to 25 minutes, until 165°F, spooning the sauce over halfway."},
  {why:"Pasta, casseroles and baked dishes: covered, then uncovered to finish, like the mac and cheese", re:/mac|pasta|penne|ziti|lasagna|lasagne|gnocchi|ravioli|tortellini|casserole|gratin|bake\b|rollatini|enchilada|risotto/, section:"heat",
   dir:()=>"Heat with the foil lid on 20 to 25 minutes. Remove the lid for the last 5 minutes."},
  {why:"Potatoes and grains: heated through and stirred", re:/potato|mashed|whipped|rice|quinoa|couscous|polenta|farro|orzo|grits|pilaf/, section:"heat",
   dir:()=>"Heat with the foil lid on 15 to 20 minutes, stirring halfway, until 165°F."},
  {why:"Roasted vegetables: uncovered and stirred, like the root vegetables", re:/roasted|vegetable|veggie|squash|carrot|cauliflower|beet|mushroom|corn\b|yam/, section:"heat",
   dir:()=>"Remove the lid and heat 15 to 20 minutes, stirring halfway."},
  {why:"Fish and seafood: gentle heat to 145°F, like the salmon", re:/salmon|fish|cod|grouper|snapper|mahi|halibut|sea bass|tuna|scallop|shrimp|lobster|crab/, section:"heat",
   dir:(n,d)=>"Heat with the foil lid on 10 to 15 minutes, until 145°F."+sauceSide(d)},
  {why:"Sliced or roasted proteins: covered tightly to 165°F, like the turkey and ham", re:/chicken|turkey|pork|ham\b|beef|steak|brisket|tenderloin|lamb|veal|duck|sausage|meat|protein|cutlet|tofu/, section:"heat",
   dir:(n,d)=>"Heat with the foil lid on 15 to 20 minutes, until 165°F."+sauceSide(d)},
  {why:"Breads: warmed uncovered, like the focaccia", re:/bread|roll\b|rolls|biscuit|focaccia|cornbread|naan|pita|baguette/, section:"heat",
   dir:()=>"Warm in the oven 8 to 10 minutes."},
  {why:"Sauces and dips: warmed and stirred, like the gravy and dips", re:/gravy|jus\b|sauce|queso|fondue|\bdip\b|soup|bisque|chowder/, section:"heat",
   dir:()=>"Warm in a saucepan over low heat, stirring, until hot. Or heat with the foil lid on 15 to 20 minutes, stirring halfway."}
];
function sauceSide(desc){
  const re=/aioli|remoulade|crema|chimichurri|tzatziki|cocktail sauce|dipping sauce|salsa|pesto/i;
  const seg=String(desc||"").split(/[,;]| and | with /i).map(x=>x.trim()).find(x=>re.test(x));
  return seg ? " Serve the "+seg.toLowerCase()+" chilled on the side." : "";
}
function inferRule(name, desc){
  const text=norm(name+" "+(desc||""));
  const nameOnly=norm(name);
  // name decides first, description only breaks ties
  for(const src of [nameOnly,text]) for(const r of RULES) if(r.re.test(src) && !(r.why.startsWith("Desserts") && SAVORY_RE.test(nameOnly))) return {section:r.section, dir:r.dir(nameOnly,desc||""), why:r.why};
  return null;
}
// Desserts: everything except the seasonal cobbler is served chilled or at room temperature (Rosie, Dec 2026)
const DESSERT_RE=/\b(tarts?|tartlets?|pies?|cakes?|cupcakes?|cheesecakes?|cookies?|brownies?|blondies?|bars?|mousse|puddings?|parfaits?|truffles?|macarons?|macaroons?|cannoli|eclairs?|cream puffs?|panna cotta|tiramisu|trifles?|crumbles?|crisps?|galettes?|tortes?|petit fours?|bon bons?|donuts?|doughnuts?|churros?|sweets?|desserts?|chocolates?|whoopie|biscotti|baklava|budino|creme brulee|pots? de creme|shortcakes?|sundaes?|gelato|sorbet|cobblers?|fudge|bark|lemon bars?|key lime|strudel)\b/;
const SAVORY_RE=/(crab|bean|fish|salmon|palm|risotto|potato|corn|zucchini|rice|quinoa|veggie|vegetable|lentil|cod|shrimp|grit|grits|polenta|arepa|hash|tuna) cakes?|pot pie|chicken|beef|pork|turkey|sausage|shepherd|tomato|onion|leek|mushroom|spinach|goat cheese tart|savory|taco|slider|\bmac\b|pasta|raw bar|salad bar|nacho|fajita|potato bar|brisket|quiche|wonton crisp|pita crisp|kale crisp|bread pudding|french toast/;
function isWarmDessert(n){ return /cobbler/.test(n); }
function makeItem(name, qty, desc){
  const nn = norm(name);
  if(DESSERT_RE.test(nn) && !SAVORY_RE.test(nn) && !isWarmDessert(nn)){
    return {name:name.trim(), qty:qty||"", section:"ready", dir:"Serve chilled or at room temperature.", ok:true, matched:true, rule:"", desc:desc||""};
  }
  // Platters, displays and boards arrive chilled and ready to serve, never heated (Rosie, Dec 2026)
  if(/\b(platters?|displays?|boards?|trays?)\b/.test(nn)){
    const h=lookup(name);
    const d0=h && h.section==="ready" ? (typeof h.dir==="function"?h.dir(desc||""):h.dir) : "Arrives ready to serve. Keep chilled, then remove the lid and set out.";
    return {name:name.trim(), qty:qty||"", section:"ready", dir:d0, ok:true, matched:true, rule:"", desc:desc||""};
  }
  if(/\bsliders?\b/.test(nn) && !/tenderloin|roast beef|lobster/.test(nn)){
    const hot=/pulled pork|pork|brisket|burger|cheeseburger|meatball|chicken|short rib|bbq|barbecue|sausage|turkey/.test(nn);
    return hot
      ? {name:name.trim(), qty:qty||"", section:"assemble", dir:"Heat the meat with the foil lid on 15 to 20 minutes, until 165°F. If the sauce came on the side, warm it with the meat. Toast the buns, add the meat, then top with the garnish or sauce.", ok:true, matched:true, rule:"", desc:desc||""}
      : {name:name.trim(), qty:qty||"", section:"assemble", dir:"Just before serving, toast the buns, add the filling, then top with the garnish or sauce.", ok:true, matched:true, rule:"", desc:desc||""};
  }
  const hit = lookup(name);
  if(hit) return {name:name.trim(), qty:qty||"", section:hit.section, dir:typeof hit.dir==="function"?hit.dir(desc||""):hit.dir, ok:hit.ok, matched:true, rule:"", desc:desc||""};
  const r = inferRule(name, desc);
  return {name:name.trim(), qty:qty||"", section:r?r.section:"heat", dir:r?r.dir:"", ok:false, matched:false, rule:r?r.why:"", desc:desc||""};
}


root.DISHES={LIBRARY,RULES,SECTIONS,SKIP,norm,lookup,makeItem};
})(window);
