import type { GroceryCategory, PurchaseCategory } from "./types";

/**
 * Pictures from words. `public/pics/<name>.svg` holds one small drawing per name; these lists say which words
 * call for which drawing. A keyword matches from the start of a word ("banan" finds Bananas and bananer), or the
 * whole word when it ends in "_". The longest match wins, so "coffee machine" beats "coffee".
 */
const FOOD: Record<string, string> = {
  banana: "banan,банан", apple: "apple,æble,яблок", pear: "pear_,pears_,pære,груш", peach: "peach,nectarine,apricot,fersken,персик,абрикос",
  plum: "plum_,plums_,prune,blomme,слив_,слива,сливы", mango: "mango,манго,papaya,melon,дын", orange: "orange,clementine,mandarin,appelsin,апельсин,мандарин",
  lemon: "lemon,lime_,limes_,citron,лимон,лайм", berries: "berr,blueberr,raspberr,blackberr,blåbær,hindbær,bær_,ягод,черник,малин",
  strawberry: "strawberr,jordbær,клубник", grapes: "grape,raisin,vindrue,rosin,виноград,изюм",
  tomato: "tomat,томат,помидор", carrot: "carrot,gulerod,gulerødder,морков", potato: "potato,kartof,картоф,картош,sweet potato,батат",
  onion: "onion,shallot,løg_,rødløg,лук_", garlic: "garlic,ginger,hvidløg,ingefær,чеснок,имбир", broccoli: "broccol,брокколи",
  cauliflower: "cauliflower,cabbage,kohlrabi,sprout,blomkål,hvidkål,капуст,цветн", leaf: "lettuce,spinach,kale,salat_,spinat,rocket,arugula,шпинат",
  herbs: "herb,dill,parsley,basil,coriander,cilantro,mint_,thyme,rosemary,chive,dild,persille,basilikum,укроп,петруш,базилик,кинз",
  cucumber: "cucumber,zucchini,courgette,agurk,squash_,pickle,огур,кабач,цукини,celery,leek,asparagus",
  pepper: "bell pepper,red pepper,yellow pepper,peppers,paprika_,chili,peberfrugt,перец", avocado: "avocado,guacamole,авокадо",
  mushroom: "mushroom,champignon,svampe,гриб,шампиньон", pumpkin: "pumpkin,butternut,græskar,тыкв,beetroot,свекл",
  peas: "pea_,peas_,edamame,green beans,ærter,горош", beans: "bean,lentil,chickpea,hummus,tofu,soy_,bønne,linser,фасол,чечевиц,нут_,хумус",
  corn: "corn_,sweetcorn,popcorn,majs,кукуруз", salad: "salad,vegetable,veg_,veggies,greens,салат,овощ,grøntsag", bread: "bread,toast,rye_,rugbrød,brød,loaf,baguette,tortilla,pita,wrap,хлеб,батон,лаваш",
  bun: "bun_,buns_,bolle,croissant,bagel,roll_,rolls_,булк,булоч,pancake,waffle", milk: "milk,mælk,oat drink,formula,молок,kefir,кефир",
  eggs: "egg_,eggs_,æg,omelet,яйц,яиц", cheese: "cheese,feta,mozzarella,parmesan,cheddar,halloumi,ost_,сыр_,сыр", yoghurt: "yog,skyr,quark,йогурт,творог,cottage cheese,сметан,creme fraiche",
  butter: "butter,smør,margarine,масло слив,сливочн", cream: "cream,fløde,сливк", chicken: "chicken,turkey,duck,kylling,kalkun,куриц,курин,индейк",
  meat: "beef,pork,steak,mince,meat,lamb,veal,oksekød,svinekød,hakket,kød,говяд,свин,фарш,мясо,телят,баранин", sausage: "sausage,hot dog,salami,chorizo,pølse,колбас,сосиск",
  bacon: "bacon,ham_,prosciutto,skinke,бекон,ветчин", fish: "fish,salmon,cod_,tuna,trout,mackerel,herring,laks,torsk,fisk,tun_,рыб,лосос,треск,тунец,сёмг,семг",
  shrimp: "shrimp,prawn,rejer,seafood,кревет", pasta: "pasta,spaghetti,noodle,macaroni,penne,lasagne,bolognese,макарон,паст_,паста,лапш,болоньез",
  rice: "rice,ris_,рис_,рис,couscous,bulgur,quinoa,buckwheat,кускус,булгур,гречк", porridge: "porridge,grød,каш", soup: "soup,broth,stock_,stock cube,suppe,bouillon,суп_,бульон,ramen",
  flour: "flour,sugar,mel_,sukker,baking,yeast,gær,мук,сахар,дрожж,starch", oats: "oat_,oats_,havregryn,cereal,muesli,granola,овсян,хлопь",
  spice: "salt_,spice,curry,cinnamon,cumin,krydderi,black pepper,peber_,соль_,соль,специ,vanilla,bay leaf", oil: "oil_,oils_,olie,vinegar,eddike,масло,уксус",
  sauce: "sauce,ketchup,pesto,mustard,mayo,salsa,passata,tomato paste,sauces,sennep,соус,горчиц,майонез,кетчуп", jam: "jam_,marmelade,marmalade,syltetøj,варень,джем",
  honey: "honey,syrup,honning,мёд_,мед_,сироп", can: "can_,cans_,tin_,tins_,canned,tinned,chopped tomato,coconut milk,kokosmælk,консерв",
  nuts: "nut_,nuts_,peanut,peanut butter,almond,cashew,walnut,hazelnut,sesame,seeds,tahini,nødder,mandler,орех,миндал,арахис,кунжут", cookie: "cookie,biscuit,cracker,crisps,chips_,snack,småkage,kiks,печен,crispbread",
  chocolate: "chocolate,cacao,cocoa,candy,sweets_,slik,chokolade,шоколад,конфет", cake: "cake,pie_,kage,торт,muffin,dessert,десерт", icecream: "ice cream,is_,sorbet,морожен",
  frozen: "ice cubes", pizza: "pizza,пицц", burger: "burger,бургер", coffee: "coffee,espresso,kaffe,кофе", tea: "tea_,teabag,te_,чай",
  juice: "juice,smoothie,cola,coke_,soda,lemonade,squash drink,saft,сок_,смузи,лимонад", water: "water,vand,danskvand,вода", wine: "wine,vin_,вино,prosecco,champagne", beer: "beer,øl_,пиво,cider",
  nappies: "napp,diaper,bleer,подгуз,pull ups", paper: "paper,tissue,toilet roll,kitchen roll,napkin,wipes,papir,бумаг,салфет,foil,baking paper,cling film",
  soap: "soap,shampoo,shower gel,conditioner,lotion,sunscreen,sæbe,мыло,шампун,крем_", detergent: "detergent,washing powder,fabric softener,dishwasher,dish tabs,bleach,cleaner,vaskemiddel,порошок,средство,opvask",
  toothbrush: "toothpaste,toothbrush,tandpasta,tandbørste,зубн", broom: "sponge,cloths,mop_,broom,губк", bin: "bin bag,bin liner,rubbish bag,trash bag,affaldspose", bottle: "baby formula,baby bottle",
  medicine: "paracetamol,ibuprofen,plaster,vitamin,medicine,витамин,лекарств", cat: "cat food,cat litter,kattemad", dog: "dog food,hundemad", plug: "batter,light bulb",
};

const THINGS: Record<string, string> = {
  coffeemachine: "coffee machine,coffee maker,espresso machine,kaffemaskine,кофемашин", purifier: "purifier,dehumidifier,air clean,очистител",
  humidifier: "humidifier,diffuser,увлажн", fountain: "fountain", vacuum: "vacuum,hoover,støvsug,roborock,roomba,пылесос", fan: "fan_,ventilator,вентилятор,aircon,air condition",
  washer: "washing machine,washer,dryer,laundry,dishwasher,vaskemaskine,vasketøj,стирк,стираль,wash clothes,fridge,oven_,freezer", tv: "tv_,television,projector,monitor,fjernsyn,телевизор", headphones: "headphone,earphone,earbud,airpod,headset,speaker,hovedtelefon,наушник",
  laptop: "laptop,computer,macbook,keyboard,tablet_,ipad,printer,kindle,ноутбук,компьютер", mobile: "iphone,smartphone,mobile,phone case", camera: "camera,kamera,photo,фото", watch: "watch_,garmin,часы",
  lamp: "lamp,desk lamp,table lamp,floor lamp,lampe,лампа,light bulb", sofa: "sofa,couch,armchair,диван", chair: "chair,stool,desk_,table_,shelf,shelves,bookcase,wardrobe,dresser,furniture,stol_,bord_,reol,стул,стол_,полк,шкаф", bed: "bed_,mattress,duvet,pillow,bedding,seng_,dyne,кроват,матрас,подушк",
  pan: "pan_,pans_,pot_,pots_,wok_,knife,knives,blender,mixer,air fryer,toaster,kettle,cook_,cooking,kitchenware,сковород,кастрюл", pram: "pram,pushchair,stroller,buggy,barnevogn,klapvogn,коляск", cot: "cot_,crib,tremmeseng",
  teddy: "teddy,babysit,nursery,baby,vuggestue,dagpleje,няня,малыш", toys: "toy,lego,duplo,playroom,playdate,legetøj,игрушк,board game,puzzle", shoe: "shoe,sneaker,boot_,boots_,running,run_,marathon,sko_,løb,обув,кроссов,бег_", scarf: "scarf,hat_,gloves,mittens,beanie,halstørklæde,шарф,шапк,варежк",
  shirt: "shirt,sweater,jumper,jacket,coat_,jeans,dress_,clothes,clothing,trousers,tøj,одежд,куртк,ironing,iron the", bag: "handbag,bag_,purse,tote,сумк", backpack: "backpack,rucksack,rygsæk,рюкзак", book: "novel,library,bibliotek,книг,reading",
  bike: "bike,bicycle,cykel,велосипед,scooter,cargo bike", car: "car_,cars_,tyre,tire_,parking,garage,bil_,bilen,машин,автомоб,car seat,driving", gym: "gym_,dumbbell,weights,kettlebell,workout,fitness,yoga,pilates,crossfit,træning,тренировк,спортзал",
  football: "football,soccer,handball,tennis,padel,match_,fodbold,футбол", wrench: "plumb,wrench,screwdriver,toolbox,tools,mechanic,repairman,electrician,handyman,vvs,сантехник,отверт,leak,drill", hammer: "hammer,assemble,hang_,mount,build,nails_,молот",
  paint: "paint,maling_,varnish,красить,покрасить,краск", mirror: "mirror,spejl,зеркал,window", box: "boxes,box_,package,parcel,basement,attic,declutter,storage,move out,pakke,коробк,посылк,подвал,return the",
  key: "key_,keys_,lock_,locksmith,nøgle,ключ", letter: "letter,mail_,email,e mail,post office,borger,application,form_,paperwork,письмо,почт", money: "rent_,bill_,bills_,tax,bank,insurance,invoice,budget,mortgage,salary,subscription,husleje,regning,skat_,forsikring,налог,счет,счёт,аренд,страхов",
  doctor: "doctor,gp_,paediatric,pediatric,hospital,health visitor,vaccin,clinic,checkup,check up,physio,læge,sundhedspleje,врач,доктор,педиатр,прививк,больниц", tooth: "dentist,dental,teeth,tandlæge,стоматолог,зубн,зуб_", medicine: "pharmacy,apotek,prescription,medicine,pills,аптек,лекарств",
  bin: "trash,rubbish,garbage,recycl,bins_,waste,skrald,affald,мусор", gift: "gift,present_,presents,birthday present,gave_,подар", cake: "birthday,fødselsdag,baptism,barnedåb,wedding,anniversary,party,день рожд,праздник,юбилей",
  passport: "passport,visa_,pas_,citizenship,residence permit,паспорт,виз_", watering: "water the,watering,vand blomster,полить", plant: "plant,flower,garden,lawn,hedge,have_,blomst,цвет_,цветы,растен,сад_,balcony", tree: "tree,forest,park_,picnic,walk_,hike,hiking,skov,træ_,camping,лес_,парк_,прогулк,playground",
  broom: "clean,tidy,sweep,mop_,bathroom,dust,gøre rent,rengøring,убрать,уборк,помыть", spray: "windows,descale,polish,disinfect", basket: "groceries,grocery,shopping,supermarket,indkøb,продукт,магазин", scissors: "haircut,hairdresser,barber,hair_,frisør,стрижк,парикмахер",
  school: "school,university,course,exam,lesson,class_,parents evening,homework,graduation,skole,школ,урок,курс", plane: "flight,airport,fly to,fly home,flying,flyv,самолёт,самолет,аэропорт,рейс", suitcase: "trip,holiday,vacation,travel,hotel,pack for,suitcase,ferie,rejse,отпуск,поездк,чемодан",
  swim: "swim,pool_,beach,sauna,svøm,плаван,бассейн", dinner: "dinner,date night,restaurant,brunch,lunch,reservation,middag,frokost,ужин,обед,ресторан", talk: "standup,stand up,meeting,1 1_,one on one,interview,workshop,sync_,møde,call with,встреч,созвон", coffee: "coffee with,café,cafe_,кофе с",
  cat: "cat_,cats_,kat_,кот_,кошк", dog: "dog_,dogs_,vet_,hund,собак,ветеринар", duck: "bath_,bathtub,ванн", wine: "concert,cinema,movie,theatre,theater,biograf,кино,концерт,театр",
};

/** Words that say little by themselves: only used when nothing above matches. */
const GENERIC: Record<string, string> = {
  phone: "call_,ring_,phone,ringe_,позвон", money: "pay_,betal,оплат", gift: "buy_", wrench: "fix_,repair,mend_,почин", book: "book_,books_,bog_", lamp: "light", box: "sort_",
  moon: "sleep_,bedtime,nap_,сон_", letter: "send_,reply,отправ", talk: "talk_,visit", plug: "electric",
};

type List = [pic: string, word: string][];
const compile = (rules: Record<string, string>): List =>
  Object.entries(rules).flatMap(([pic, words]) => words.split(",").filter(Boolean).map((w): [string, string] => [pic, ` ${w.replace(/_$/, " ")}`]));
const food = compile(FOOD);
const things = compile(THINGS);
const generic = compile(GENERIC);

/** The picture whose keyword matches `name` most closely, trying each list in turn. */
function find(name: string, ...lists: List[]): string | null {
  const s = ` ${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  for (const list of lists) {
    let best: string | null = null;
    let len = 0;
    for (const [pic, word] of list) {
      if (word.length > len && s.includes(word)) {
        best = pic;
        len = word.length;
      }
    }
    if (best) return best;
  }
  return null;
}

const AISLE: Record<GroceryCategory, string> = {
  produce: "salad", dairy: "milk", meat: "meat", bakery: "bread", pantry: "can", frozen: "frozen", drinks: "juice", household: "soap", other: "basket",
};
const CATEGORY: Record<PurchaseCategory, string> = {
  electronics: "laptop", appliance: "plug", kitchen: "pan", furniture: "sofa", baby: "teddy", sports: "gym", tools: "wrench", clothing: "shirt", vehicle: "car", other: "box",
};

export const groceryPic = (name: string, aisle: GroceryCategory) => find(name, food, things) ?? AISLE[aisle];
/** A food the baby eats; a pan for anything not drawn yet. */
export const foodPic = (name: string) => find(name, food) ?? "pan";
/** Tasks and events get a picture only when a word in them says which. */
export const taskPic = (title: string) => find(title, things, food, generic);
export const eventPic = (title: string) => find(title, things);
/** Something owned or wished for: by name, then by category, else a wrapped gift. */
export const thingPic = (name: string, category?: PurchaseCategory) => find(name, things, food, generic) ?? (category ? CATEGORY[category] : "gift");

export const picUrl = (pic: string) => `/pics/${pic}.svg`;

export const ALL_PICS = [
  ...new Set([...[food, things, generic].flatMap((l) => l.map(([p]) => p)), ...Object.values(AISLE), ...Object.values(CATEGORY)]),
];
