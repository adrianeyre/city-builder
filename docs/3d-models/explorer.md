# Explorer

[← All 3D models](README.md) · [← Disasters and effects](disasters-and-effects.md)

The Explorer is the character you walk, drive, ride and fly around the city as in Explore. You choose a
Figure (one of twelve, over six builds), any of 28 hairstyles in any colour, any skin colour, a
Face (eyes and eye colour, eyebrows, nose, mouth, facial hair, glasses, details such as freckles,
and earrings), an Outfit (a top, a bottom, shoes and headwear, each in a style and colour),
accessories (neckwear, a bag, something on the wrist, gloves) and something to hold. They are the same in every city. The bodies are built on the CC0 MakeHuman base mesh;
the faces' features, hair, clothes and accessories are modelled in code. Everything is generated
by `tools/people` in this repository
([ADR-0019](../architectural-decision-record/0019-people-generated-in-the-public-repo.md)) and
exported as GLB files that Explore loads when you press Explore.

<img src="../images/models/explorer.webp" alt="The twelve Explorer Figures side by side, each in a different Outfit" width="2400" height="613">

## How the pieces fit together

Each Figure, each hairstyle on each Figure, and each Outfit and accessory style is a separate GLB,
swapped in at run time. Bodies, hair and clothes are skinned: every vertex is weighted to up to
four of the Explorer's joints (pelvis, spine, neck, shoulders, elbows, wrists, hips, knees and
ankles), so shoulders, elbows and knees bend smoothly as the walk and run cycles, done in code,
turn the joints. Each piece is still split into the body's segments (head, torso, pelvis, upper
arms, forearms, hands, thighs, shins and feet), so a body part a garment covers completely is not
drawn at all.

The bodies are realistic human figures (about 36,000 triangles with the face), morphed from the
MakeHuman base mesh for each build and Figure: real anatomy from the collarbones and shoulder
blades to the kneecaps and ankle bones, hands with jointed fingers and nails, closed round a
handle or cupped round a cup when holding something, and skin shaded with ambient occlusion and a
warm subsurface tint. Clothes are cloth fitted to each build: they bridge hollows rather than
following them, fall straight from the chest, hang in folds at the elbows and knees, and carry
collars, plackets, buttons, zips, cuffs, ribbing, pockets, seams, stitching and knit, check and
quilted textures. Shoes are built on a last over the foot, with soles, welts, laces and eyelets.
Every piece is decimated to a triangle budget that keeps its silhouette, and Meshopt-compressed.

Every style is fitted to each build and checked automatically: every Figure has been tried in
every style, at rest and mid-stride, and no skin or hair shows through any piece. Tops always sit
outside bottoms at the waist, trouser hems outside shoes (wellies go over them instead), and
long hair rests on clothes rather than in them, clear of the sleeves as the arms swing. Headwear
goes over a cropped version of every hairstyle. A dress covers the bottom; long sleeves hide
anything worn on the wrist. Necklaces, scarves and bags are fitted once for every top, and the
game shows the fit for the top being worn.

Clothes are coloured at run time from a palette of 16 colours drawn from the art bible, in one
main colour and, for some styles, a trim colour. Skin, hair (with the eyebrows and any facial hair)
and eyes are recoloured at run time too: the shader turns each Figure's own colour into the one
chosen, keeping the shading and strand detail, so any colour works. Lips, freckles and blush follow
the skin.

## Figures

| Figure | Build | Description |
| --- | --- | --- |
| **Ana** | Slim | Light-medium skin, long straight dark-brown hair. |
| **Mei** | Slim | Fair skin, black hair in a bun. |
| **Adrian** | Average | Medium skin, short chestnut crop. |
| **Priya** | Average | Brown skin, a long black ponytail. |
| **Kofi** | Sturdy | Deep-brown skin, close-shaved head. |
| **Jonah** | Sturdy | Fair skin, curly auburn hair. |
| **Yuki** | Petite | Fair skin, a black bob. |
| **Rosa** | Petite | Medium skin, a grey pixie cut, round glasses and the lines of age. |
| **Amara** | Tall | Deep skin, long black box braids. |
| **Tomás** | Tall | Light-medium skin, a dark-brown quiff. |
| **Malik** | Broad | Brown skin, a buzz cut and a short beard. |
| **Arthur** | Broad | Fair skin, white hair in a side part, a moustache and the lines of age. |

| Build | Height | Description |
| --- | --- | --- |
| **Slim** | 1.69 m | Narrow shoulders, a bust and fuller hips, slender limbs. |
| **Average** | 1.76 m | Medium proportions. |
| **Sturdy** | 1.81 m | Broad shoulders, heavier limbs and a fuller middle. |
| **Petite** | 1.60 m | Small and narrow-shouldered, with a bust and wider hips. |
| **Tall** | 1.90 m | Long-limbed and lean, with some muscle definition. |
| **Broad** | 1.84 m | Wide, heavily muscled shoulders and limbs, and a full middle. |

## Hair

Every hairstyle can be worn by every Figure (each Figure starts with its own), fitted to that
Figure's head, with sculpted clumps and strand grooves following the style's flow. Each also has
a cropped version worn under headwear.

| Hair | Styles |
| --- | --- |
| **Short** | Close shave, Buzz cut, Short crop, Curly, Side part, Quiff, Undercut, Cornrows, Pixie cut, Afro |
| **Tied up** | Man bun, Bun, Space buns, Ponytail, High ponytail |
| **Long** | Bob, Shoulder-length waves, Long straight, Long with fringe, Long curls, Box braids, Locs |
| **New** | Mohawk, Slicked back, Mullet, Pigtails, Curtains, Skin fade |

## Face

<img src="../images/models/explorer-faces.webp" alt="One Figure's head repeated in a grid, a row for each face feature: eyes, eyebrows, nose, mouth, facial hair, glasses, details and earrings, with every choice of each" width="1600" height="1282">

Each Figure's GLB carries its bare head (skull, ears and neck) and every choice of every face
feature as a separate piece, fitted to that Figure's own head by casting rays onto it, so every
choice sits right on every face. The game shows one of each. A Figure starts with its own choices;
changing Figure starts from that Figure's again.

| Feature | Choices |
| --- | --- |
| **Eyes** | Round, Almond, Large, Narrow, Lashes, Hooded, Upturned, Downturned, Monolid; each an eyeball in its socket with upper and lower lids, a lash line, an iris in the chosen eye colour, a pupil and a catchlight |
| **Eyebrows** | Natural (the Figure's own), Thick, Thin, Arched, Straight, Bushy, Rounded, Angled, Feathered; built from tapered clumps of hair |
| **Nose** | Rounded (the Figure's own), Button, Straight, Broad, Long, Roman, Snub, Wide and flat, Pointed; with a bridge, tip, wings and nostrils |
| **Mouth** | Smile, Big smile, Grin (open, with teeth), Neutral, Smirk, Full lips, Pout, Laugh, Thin lips, Surprised |
| **Facial hair** | None, Stubble, Moustache, Goatee, Short beard, Full beard, Handlebar moustache, Chin strap, Mutton chops, Soul patch, Pointed beard; clumped shells thinning to nothing at a smooth edge, clear of the lips and ears |
| **Glasses** | None, Round (gold wire), Square, Sunglasses, Aviators, Cat-eye, Browline, Slim rectangle, Oversized round, Sports wraps, Hexagonal (gold wire), Wayfarers (dark lenses), Half-moon readers (silver), Shield shades (one tinted lens); temples run along the head and over the ears |
| **Details** | None, Freckles, Blush, Beauty spot, Eyeliner, Scar, Laugh lines; freckles, blush and scar follow the chosen skin colour |
| **Earrings** | None, Studs, Hoops, Pearl drops, Huggies, Drop dangles, Teardrops, Chandeliers, Ear climbers, Tassels; on both ears (chosen on the Accessories tab) |

<img src="../images/models/explorer-face-mix.webp" alt="Explorer heads with mixed choices: glasses, beards, earrings, freckles, headwear, and different skin, hair and eye colours" width="1600" height="189">

## Held items

<img src="../images/models/explorer-items.webp" alt="The 26 items the Explorer can hold in a grid: takeaway coffee, smartphone, umbrella, briefcase, shopping bag, bouquet, ice cream, book, camera, balloon, tennis racket, cricket bat, torch, water bottle, skateboard, guitar case, lantern, watering can, toolbox, picnic basket, paint tin, fishing rod, teddy bear, newspaper, trophy and magnifying glass" width="1600" height="2265">

The Explorer holds one item in the right hand, or nothing. Each is its own GLB, modelled at full
detail (5,000 to 11,500 triangles) with bevelled edges and several materials. The right hand closes
round it: a fist round a handle, or a hand cupped round something wider such as a cup or a phone.
Items are carried one of two ways. At the side, the arm hangs and the item swings a little as the
Explorer walks. Raised in front, the forearm points forwards and stays still. Each item is
modelled upright in its carry pose, about the centre of the hand, and the game hangs it from the
wrist turned to match, so it moves with the hand. Every item clears the legs and the ground.

| Item | Carried | Description |
| --- | --- | --- |
| **Takeaway coffee** | Raised in front | A paper cup of coffee with a ribbed cardboard sleeve and a domed sip lid. |
| **Smartphone** | Raised in front | A modern smartphone with an aluminium frame, a glowing glass screen and a triple camera. |
| **Umbrella** | Raised in front | An open umbrella with a two-tone eight-panel canopy and a curved crook handle. |
| **Briefcase** | At the side | A brown leather briefcase with piped edges, a stitched flap with two brass clasps and a padded handle on brass loops. |
| **Shopping bag** | At the side | A kraft paper shopping bag with twisted paper handles, a baguette, celery and a carton of milk peeking out of the top. |
| **Bouquet** | Raised in front | A bouquet of roses, tulips, gypsophila and eucalyptus wrapped in kraft paper and tied with a twine bow. |
| **Ice cream** | Raised in front | A waffle cone of vanilla and strawberry soft-serve with a chocolate flake and a drizzle of raspberry sauce. |
| **Book** | At the side | A cloth-bound hardback with a rounded, banded spine and a ribbon bookmark. |
| **Camera** | Raised in front | A retro-styled mirrorless camera with a silver top plate, knurled dials, leatherette body and a prime lens. |
| **Balloon** | Raised in front | A glossy red balloon floating on a curly ribbon tied to a little toggle in the hand. |
| **Tennis racket** | At the side | A tennis racket with a navy graphite frame, a white overgrip and a woven string bed, carried pointing forwards. |
| **Cricket bat** | At the side | A willow cricket bat with a navy and gold sticker band and a red rubber grip, carried pointing forwards. |
| **Torch** | At the side | A knurled aluminium torch with a finned head, a glowing lens and a tail cap with a rubber button and a lanyard. |
| **Water bottle** | Raised in front | An insulated stainless steel water bottle with a powder-coated body and a screw cap with a carry loop. |
| **Skateboard** | At the side | A seven-ply maple skateboard with grip tape, a painted graphic, metal trucks and white urethane wheels. |
| **Guitar case** | At the side | A guitar-shaped hard case in brown leatherette with chrome latches, carried by its leather side handle. |
| **Lantern** | At the side | A red hurricane lantern with a glass globe in a wire guard, a glowing flame and a wire bail handle. |
| **Watering can** | At the side | A galvanised metal watering can with an oval body, a long spout ending in a brass rose and a top handle. |
| **Toolbox** | At the side | A red steel toolbox with pressed ribs, chrome latches and a folding handle with a rubber grip. |
| **Picnic basket** | At the side | A wicker picnic hamper with two lids, leather straps and buckles, an arched cane handle and a gingham cloth peeking out. |
| **Paint tin** | At the side | A tin of paint with a printed label and colour swatch, a pressed lid with a drip of paint down its side and a wire handle with a plastic grip. |
| **Fishing rod** | At the side | A spinning rod with a cork handle, a spinning reel, whipped line guides and a red and white float dangling from its tip, carried pointing forwards. |
| **Teddy bear** | At the side | A soft plush teddy bear with a pale muzzle, bead eyes, stitched nose and paw pads and a red satin bow, carried dangling by one paw. |
| **Newspaper** | At the side | A rolled-up newspaper with columns of print, a headline and a photograph showing, held round the middle by a paper band. |
| **Trophy** | Raised in front | A polished gold loving-cup trophy with scrolled handles and a lidded top on a black plinth with an engraved silver plate. |
| **Magnifying glass** | Raised in front | A magnifying glass with a turned dark handle, brass fittings and a clear convex lens in a bevelled brass rim, held up in front. |

## Outfit styles

| Slot | Style | Description |
| --- | --- | --- |
| Top | **T-shirt** | A crew-neck T-shirt with short sleeves. |
| Top | **Hoodie** | A loose hoodie with the hood down, drawstrings, a kangaroo pocket and ribbed cuffs (trim colour: lining and strings). |
| Top | **Bomber jacket** | A zipped jacket with a ribbed collar, cuffs and hem (trim colour). |
| Top | **Knit jumper** | A cable-knit jumper with ribbed neck, cuffs and hem. |
| Top | **Vest top** | A sleeveless top with a scoop neck and shoulder straps. |
| Top | **Shirt** | A long-sleeved collared shirt with a button placket (trim colour: buttons and cuffs). |
| Top | **Polo shirt** | A piqué polo with a ribbed collar and sleeve bands (trim colour) and a three-button placket. |
| Top | **Sports jersey** | A sports shirt with contrast side panels, collar band and sleeve hems (trim colour). |
| Top | **Crop top** | A short-sleeved top cut above the waist. |
| Top | **Roll neck** | A cable-knit roll-neck jumper with ribbed cuffs and hem. |
| Top | **Cardigan** | A V-neck cardigan with a button placket (trim colour: buttons) and ribbed cuffs and hem. |
| Top | **Denim jacket** | A denim jacket with a collar, yoke seams, chest pockets and buttons (trim colour). |
| Top | **Puffer jacket** | A quilted puffer with padded baffles, a high zipped collar and cuffs and hem in the trim colour. |
| Top | **Blazer** | A tailored blazer with lapels over a shirt front (trim colour) and two buttons. |
| Top | **Dress** | A short-sleeved dress with a fitted bodice and a pleated skirt above the knee; it replaces the bottom. |
| Top | **Long-sleeve tee** | A crew-neck T-shirt with long sleeves and ribbed cuffs. |
| Top | **Henley** | A long-sleeved knit henley with a short buttoned placket (trim colour: buttons). |
| Top | **Breton stripe** | A boat-neck top with stripes round the body and three-quarter sleeves (trim colour). |
| Top | **Rugby shirt** | A heavy rugby shirt with wide hoops round the body and sleeves (trim colour), a collar in the trim colour and a buttoned placket. |
| Top | **Flannel shirt** | A buffalo-check flannel shirt with a collar, chest pockets and buttoned cuffs. |
| Top | **Sweatshirt** | A loose crew-neck sweatshirt with a ribbed neck, cuffs and hem band. |
| Top | **Zip hoodie** | A zipped hoodie with the hood down, drawstrings, side pockets and ribbed cuffs and hem in the trim colour. |
| Top | **Track top** | A zipped track top with a stand collar and stripes down the sleeves (trim colour). |
| Top | **Windbreaker** | A light, glossy zipped shell with a hood and a chest panel in the trim colour. |
| Top | **Raincoat** | A long hooded raincoat in glossy rubberised cloth, buttoned down the front (trim colour). |
| Top | **Trench coat** | A double-breasted trench coat with epaulettes, a belt and a skirt to the knee. |
| Top | **Parka** | A long padded parka with a hood, a zip, a drawstring waist, flap pockets and a sleeve pocket. |
| Top | **Peacoat** | A double-breasted wool peacoat with a broad collar and lapels, two rows of black buttons and flap pockets. |
| Top | **Quilted gilet** | A sleeveless quilted gilet with a high collar and a zip in the trim colour. |
| Top | **Shirt and waistcoat** | A buttoned waistcoat (main colour) over a long-sleeved shirt (trim colour). |
| Top | **Lab coat** | A knee-length lab coat with lapels, white buttons, a breast pocket and hip pockets. |
| Top | **Halter top** | A fitted top tied behind the neck, with bare shoulders. |
| Top | **Boat-neck top** | A fitted top with a wide boat neck and three-quarter sleeves. |
| Top | **Sundress** | A square-necked sleeveless dress with a belt (trim colour) and a flared skirt; it replaces the bottom. |
| Top | **Maxi dress** | A V-neck dress with short sleeves and a tiered skirt to the ankle; it replaces the bottom. |
| Bottom | **Jeans** | Straight jeans with seams and back pockets. |
| Bottom | **Shorts** | Loose knee-length shorts with turn-ups. |
| Bottom | **Chinos** | Slim chinos with turn-ups and a belt (trim colour) with a steel buckle. |
| Bottom | **Skirt** | A pleated A-line skirt over the knee, with a waistband (trim colour). |
| Bottom | **Joggers** | Loose joggers with ribbed ankle cuffs, a side stripe and drawstrings (trim colour). |
| Bottom | **Cargo trousers** | Loose trousers with bellows pockets on the thighs and a belt (trim colour). |
| Bottom | **Leggings** | Close-fitting leggings with a ribbed waist and ankles. |
| Bottom | **Pleated skirt** | A knife-pleated skirt above the knee with a waistband (trim colour). |
| Bottom | **Suit trousers** | Straight trousers with pressed creases and a belt (trim colour). |
| Bottom | **Cropped trousers** | Trousers ending halfway down the shin. |
| Bottom | **Denim cut-offs** | Short denim shorts with frayed hems, pockets and a fly. |
| Bottom | **Wide-leg trousers** | Trousers falling wide from the hip, with pressed creases. |
| Bottom | **Flares** | Jeans fitted to the knee and flaring to the hem. |
| Bottom | **Skinny jeans** | Close-fitting jeans with seams and back pockets. |
| Bottom | **Bootcut jeans** | Jeans with a slight flare over the boot. |
| Bottom | **Track pants** | Jersey track pants with stripes down the legs (trim colour) and a drawstring waist. |
| Bottom | **Bermuda shorts** | Tailored shorts to the knee with turn-ups and a belt (trim colour). |
| Bottom | **Running shorts** | Short jersey running shorts with side stripes (trim colour) and a drawstring. |
| Bottom | **Board shorts** | Long board shorts with side stripes (trim colour), a drawstring and a flapped pocket. |
| Bottom | **Mini skirt** | A short A-line skirt with a waistband (trim colour). |
| Bottom | **Midi skirt** | A flared skirt to the calf. |
| Bottom | **Maxi skirt** | A long, full skirt to the ankle. |
| Bottom | **Wrap skirt** | A skirt wrapped across the front and tied at the side (trim colour). |
| Bottom | **Kilt** | A pleated check kilt with a waistband (trim colour). |
| Bottom | **Dungarees** | Denim dungarees with a bib, braces and buckles over the top. |
| Shoes | **Trainers** | Trainers with a white sole and a contrast heel, collar, flash and laces (trim colour). |
| Shoes | **Boots** | Lace-up ankle boots with chunky soles (trim colour: laces). |
| Shoes | **Smart shoes** | Low leather shoes with a toe cap. |
| Shoes | **Sandals** | Strappy sandals with a footbed (trim colour). |
| Shoes | **High-tops** | Canvas high-top trainers with a rubber toe cap, side stripe (trim colour) and laces. |
| Shoes | **Running shoes** | Knit running shoes on a thick foam sole, with laces (trim colour). |
| Shoes | **Loafers** | Leather loafers with a moccasin toe and a saddle strap. |
| Shoes | **Chelsea boots** | Ankle boots with elastic side panels (trim colour) and a pull tab. |
| Shoes | **Wellies** | Tall rubber boots worn over the trouser legs. |
| Shoes | **Canvas pumps** | Low canvas shoes with a rubber toe cap and sole and laces. |
| Shoes | **Platform trainers** | Trainers on a deep white platform sole, with laces and a heel tab. |
| Shoes | **Brogues** | Leather brogues with punched detail along the seams and a welted sole. |
| Shoes | **Heels** | Pointed court shoes on a slim heel. |
| Shoes | **Ballet flats** | Round-toed flats with a toe cap. |
| Shoes | **Ankle boots** | Polished leather ankle boots on a block heel, with pull loops. |
| Shoes | **Hiking boots** | Chunky hiking boots with a deep lugged sole, a toe cap, a heel tab and seven pairs of eyelets. |
| Shoes | **Cowboy boots** | Tall pointed boots with a stacked heel, pull loops and a shaft in the trim colour. |
| Shoes | **Flip-flops** | Foam flip-flops with a toe post and straps (trim colour). |
| Shoes | **Mules** | Square-toed backless mules on a leather sole. |
| Shoes | **Clogs** | Chunky backless clogs on a thick wooden sole. |
| Shoes | **Skate shoes** | Chunky skate shoes with a side stripe (trim colour), a heel tab and a white sole. |
| Headwear | **None** | Just the hairstyle. |
| Headwear | **Cap** | A six-panel cap with a peak (trim colour: peak and button). |
| Headwear | **Beanie** | A ribbed knit beanie with a turned-up cuff. |
| Headwear | **Sun hat** | A wide-brimmed sun hat with a band (trim colour). |
| Headwear | **Cycle helmet** | A vented cycle helmet with chin straps (trim colour: stripes). |
| Headwear | **Bucket hat** | A soft bucket hat with a sloping brim and a band (trim colour). |
| Headwear | **Fedora** | A felt fedora with a pinched, dented crown, a band (trim colour) and a snap brim. |
| Headwear | **Flat cap** | A soft flat cap with a short peak. |
| Headwear | **Beret** | A slouched beret with a little stalk on top. |
| Headwear | **Hard hat** | A safety helmet with ridges and a peak all round. |
| Headwear | **Top hat** | A tall top hat with a band (trim colour) and a curled brim. |
| Headwear | **Bandana** | A patterned bandana over the head, knotted at the back with two tails. |
| Headwear | **Snapback** | A flat-peaked cap with a structured crown and a snap strap (trim colour: peak). |
| Headwear | **Sun visor** | A peak on a band, with the hair showing over it. |
| Headwear | **Panama** | A woven straw Panama with a pinched crown and a band (trim colour). |
| Headwear | **Cowboy hat** | A wide-brimmed cowboy hat with curled sides and a band (trim colour). |
| Headwear | **Bobble hat** | A ribbed knit hat with a turned-up cuff and a bobble (trim colour). |
| Headwear | **Trapper hat** | A quilted trapper hat with ear flaps and a fur lining (trim colour). |
| Headwear | **Headband** | A broad band round the head, the hair as it is. |
| Headwear | **Headscarf** | A patterned scarf over the hair, tied at the nape (trim colour: the print). |
| Headwear | **Bowler** | A rounded bowler hat with a band and a curled brim. |
| Headwear | **Boater** | A flat-topped straw boater with a ribbon band (trim colour). |
| Headwear | **Sailor hat** | A sailor's cap with a stitched, turned-up brim. |
| Headwear | **Party hat** | A striped party cone (trim colour) with a pompom. |
| Headwear | **Tiara** | A gold tiara set with bright stones. |
| Headwear | **Chef's hat** | A tall pleated chef's toque. |

## Accessories

Each accessory slot can be left empty. Necklaces, scarves and bags are fitted over every top, so
they sit right whatever is worn. Earrings are part of the Figure, fitted to its ears.

| Slot | Style | Description |
| --- | --- | --- |
| Earrings | **Studs**, **Hoops**, **Pearl drops**, **Huggies**, **Drop dangles**, **Teardrops**, **Chandeliers**, **Ear climbers**, **Tassels** | Gold, silver and pearl earrings on both ears. |
| Neckwear | **Pendant chain** | A fine chain with a pendant. |
| Neckwear | **Bead necklace** | A string of beads (main colour). |
| Neckwear | **Choker** | A band round the neck. |
| Neckwear | **Knitted scarf** | A ribbed knitted scarf wound round the neck with fringed ends (trim colour: stripes). |
| Neckwear | **Neckerchief** | A small knotted neckerchief. |
| Neckwear | **Tie** | A long tie with a knot at the collar (trim colour: stripes). |
| Neckwear | **Bow tie** | A tied bow tie at the collar. |
| Neckwear | **Lanyard** | A lanyard with a pass on a clip. |
| Neckwear | **Pearls** | A string of pearls. |
| Neckwear | **Silk scarf** | A small silk scarf knotted at the side (trim colour: the print). |
| Neckwear | **Snood** | A chunky knitted loop round the neck. |
| Neckwear | **Locket** | A fine chain with a gold locket. |
| Neckwear | **Headphones** | Over-ear headphones resting round the neck. |
| Bag | **Backpack** | A backpack with padded straps, webbing and a zipped front pocket. |
| Bag | **Satchel** | A leather satchel on a strap across the body, with a buckled flap. |
| Bag | **Tote bag** | A canvas tote over the shoulder. |
| Bag | **Bum bag** | A zipped bum bag on a belt round the waist. |
| Bag | **Crossbody bag** | A small bag on a long strap across the body. |
| Bag | **Messenger bag** | A large flapped messenger bag on a strap across the body, with a stripe (trim colour). |
| Bag | **Duffel bag** | A barrel-shaped holdall over the shoulder. |
| Bag | **Sling bag** | A slim bag slung across the back on one strap. |
| Bag | **Gym sack** | A drawstring bag on cord straps. |
| Bag | **Roll-top backpack** | A waterproof backpack with a rolled, buckled top. |
| Bag | **Hiking pack** | A tall hiking pack with a sleeping mat, hip belt and side pockets. |
| Bag | **Handbag** | A structured handbag with a flap and a gold clasp. |
| Bag | **Laptop bag** | A slim zipped laptop bag on a strap across the body. |
| Wrist | **Watch**, **Fitness band**, **Bangles**, **Beaded bracelet**, **Smartwatch**, **Gold watch**, **Cuff**, **Charm bracelet**, **Sweatband**, **Friendship bracelet** | Worn on the wrist; hidden under long sleeves and long gloves. |
| Gloves | **Knitted gloves**, **Leather gloves**, **Fingerless gloves**, **Winter gloves**, **Cycling mitts**, **Ski gloves**, **Driving gloves** | Fitted over the open hand and both closed hands. |

## Pedestrians

People walk the pavements of the city, on the map and in Explore, each dressed differently. They
are built from the Explorer's own Figures, hair and wardrobe, so the people on the street look
like the Explorer.

<img src="../images/models/pedestrians-explore.webp" alt="The Explorer walking towards a junction in Explore, with pedestrians in different clothes on the pavements round a monument, glass towers and brick offices" width="1600" height="615">

**In Explore**, every pedestrian gets a random look of their own: any Figure, a hair style, skin,
hair and eye colours, face choices, and an Outfit in colours from the palette, with a takeaway
coffee, a phone, an umbrella, a briefcase or another street item in hand about a quarter of the
time. The look is merged into one skinned mesh with its colours baked in, so each person is one
draw. Bags, the chunkier neckwear, work wear and fancy dress are left out; top hats, cowboy
hats, kilts, wellies and the like are rare. Up to 24 walk round the camera (8 on the lowest quality tier), and they cast a
shadow within 40 m.

<img src="../images/models/pedestrians-map.webp" alt="The map at the closest zoom: pedestrians walking the pavements beside houses, flats and shops" width="1300" height="800">

**On the map**, twelve figures are rendered from the same models, one per Figure, each in its own
everyday outfit, walking in each of the four directions (eight frames of the same walk cycle as
in Explore, and a standing frame). Every frame is split into layers rendered in white (skin, hair,
top, bottoms, shoes, and a hat or bag) plus its shadow, and each layer is tinted with the
person's own colours from the Explorer palette, so no two people are dressed alike.

| Figure | Outfit |
| --- | --- |
| Ana | Dress, sandals and a tote bag |
| Mei | Shirt, pleated skirt, loafers and a crossbody bag |
| Adrian | Hoodie, joggers, trainers and a cap |
| Priya | Jumper, jeans, boots and a backpack |
| Kofi | T-shirt, shorts and running shoes |
| Jonah | Denim jacket, chinos, Chelsea boots and a satchel |
| Yuki | Turtleneck, skirt and smart shoes |
| Rosa | Cardigan, capris, loafers, a sun hat and glasses |
| Amara | Dress and trainers |
| Tomás | Polo shirt, cargo trousers and high-tops |
| Malik | Bomber jacket, jeans, trainers and a beanie |
| Arthur | Blazer, suit trousers, smart shoes and a flat cap |

[← All 3D models](README.md) · [← Disasters and effects](disasters-and-effects.md)
