// Reviewed game developers, co-developers and publishers. Includes studios
// without a current graduate listing: new openings can enter the feed daily.
// Review new employers against https://gamemakers.jp/company-list and the
// company's business/credits page. A listing in a directory alone is not enough.
const studios = new Set(`
1-up-studio.jp 8ing.co.jp accessgames.co.jp acquire.co.jp aiming-inc.com alfasystem.net
altplus.co.jp alvion.co.jp amata.co.jp amazing-game.co.jp ambition.ne.jp angoo.co.jp
applibot.co.jp aquaplus.jp arcsystemworks.jp arika.co.jp artdink.co.jp artepiazza.com arzest.jp
asobimo.com asobism.co.jp bandainamcoent.co.jp bee-tribe.jp bexide.co.jp beyondjapan.co.jp
bitgroove.net boi.jp brownie-games.co.jp bullets.co.jp byking.jp camelot.co.jp
caproduction.co.jp cattle-call.co.jp cave.co.jp city-connection.co.jp claphanz.com
claytechworks.co.jp cloud-creative-studios.com cloverlab.jp colopl.co.jp colorfulpalette.co.jp
colyinc.com compileheart.com crafts-meister.co.jp crossfd.co.jp crossplus-studio.jp
cyberstep.com d-o-inc.co.jp dank-hearts.co.jp dimps.co.jp dmmgames.co.jp drecom.co.jp
eelgamestudio.com elementree.co.jp evolve.ne.jp exzeal.co.jp f4samurai.jp falcom.co.jp
flamehearts.co.jp g-blossom.com g-rounding.com g2-studios.net games.aktsk.jp gamestudio.co.jp
gbj.co.jp geeplus.jp geishatokyo.com gemdrops.co.jp gendesign.co.jp geniussonority.co.jp
granzella.co.jp grasshopper.co.jp gree-studios.com grenge.co.jp grezzo.co.jp gu3.co.jp
gungho.co.jp guru-guru.net gzeal.co.jp hallab.co.jp hamster.co.jp hand.co.jp
happyelements.co.jp headlock.jp hexadrive.jp hinata3.co.jp historia.co.jp hit-point.co.jp
hunex.co.jp hyde.co.jp i-rori-ent.com i.colopl.co.jp ilca.co.jp ilinx.co.jp
indie-us-games.co.jp indieszero.co.jp infight.co.jp inti.co.jp intsys.co.jp jupiter.co.jp
k2-games.com k2-games.snar.jp kairosoft.net klab.com kms3.com kojimaproductions.jp
kw-games.co.jp lab.bandainamco-am.co.jp lancarse.co.jp landho.co.jp lasengle.co.jp level5.co.jp
logicalbeat.jp mages.co.jp mankindgames.jp marv.jp matrixsoft.co.jp media-vision.co.jp
metro-japan.com mkitchen.co.jp mobilefactory.jp monkeycraft.co.jp monolithsoft.co.jp
mossjp.co.jp mtwo.co.jp mutan.co.jp mydearestvr.com neilo.co.jp nestopi.co.jp neuron-age.co.jp
nexon.co.jp nextninja.net nhn-playart.com nippon1.co.jp nitroplus.co.jp nowpro.co.jp ofcr.co.jp
one-or-eight.co.jp orca-inc.co.jp orgesta.com otwo.jp paon-dp.com pittcompany.com pixyda.co.jp
platinumgames.co.jp pocketpair.jp polyphony.co.jp ponos.jp poppin-games.com pyramid-inc.net
q-games.com qdsoft.co.jp qmax.co.jp qualiarts.jp r-force.co.jp racjin.co.jp razest.co.jp
riz.co.jp
rocketstd.co.jp rudel.jp safarigames.com sandlot.jp sas-tokyo.co.jp silverstar.co.jp
smileaxe.com smileboom.com snk-corp.co.jp soft-gear.co.jp soleilgamestudios.com
sonicpowered.co.jp sonyinteractive.com sowhat-inc.com spike-chunsoft.co.jp srd.co.jp
starfactory-inc.co.jp sting.co.jp stirsystem.jp success-corp.co.jp
sugarcut.co.jp sumzap.co.jp supertrickgames.com syn-sophia.co.jp taito.co.jp tamsoft.co.jp
techcross.co.jp tendagames.co.jp thinkandfeel.co.jp three-rings.net tomcreate.co.jp tose.co.jp
toydea.com toylogic.co.jp tri-ace.co.jp tri-crescendo.co.jp unico-inc.jp uniteplus.jp
upper-ground.jp vanillaware.co.jp vgd.co.jp visual-arts.jp voltage.co.jp vridge.co.jp wfs.games
will-net.co.jp winlight.co.jp xeen.co.jp yostar.snar.jp yukes.co.jp
`.trim().split(/\s+/));

// Shared hiring services must identify a specific game subsidiary or tenant.
const portals = new Map([
    ['hrmos.co', /^\/pages\/(?:aiming|unbound)(?:\/|$)/],
    ['recruit.jobcan.jp', /^\/(?:success-corp(?:\/|$)|nhn\/job_offers\/2274787\/?$)/],
    ['open.talentio.com', /^\/r\/1\/c\/wonderplanet(?:\/|$)/],
    ['wx113.wadax-sv.jp', /^\/pygmy\.jp\//]
]);
export function gameEmployer(url) {
    if (url.protocol !== 'https:') return false;
    const tenant = portals.get(url.hostname);
    if (tenant) return tenant.test(url.pathname);
    return studios.has(url.hostname.replace(/^(?:www|recruit|ssl)\./,''));
}
