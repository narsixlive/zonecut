// Every word of the « Tutoriel » lives here: edit the copy freely.
// Rule: each « label » quoted below must be the exact text shown in the editor
// (tour.test.tsx checks it, and checks that every target still exists).

export type TourSide = "top" | "bottom" | "left" | "right";

export interface TourStep {
  id: string;
  /** `data-tour` names to light up: the first one visible on screen wins. */
  targets: readonly string[];
  title: string;
  text: string;
  /** Where the bubble goes when there is room; otherwise it finds another side. */
  side: TourSide;
  /** Small windows and phones show one panel at a time: the one this step needs. */
  panel?: "media" | "timeline" | "inspector";
}

export const TOUR_LABELS = {
  start: "Tutoriel",
  close: "Fermer le tutoriel",
  back: "Retour",
  next: "Suivant",
  done: "C’est bon",
  counter: (step: number, total: number) => `Étape ${step} sur ${total}`,
};

export const DESKTOP_TOUR_STEPS: readonly TourStep[] = [
  {
    id: "import",
    targets: ["import", "assets"],
    panel: "media",
    side: "right",
    title: "Importe ta vidéo",
    text: "Dans « Médias », clique sur « Importer » et choisis ta vidéo. Si ton projet est vide, elle se pose toute seule sur la timeline. Les suivantes, tu les glisses toi-même sur la timeline.",
  },
  {
    id: "player",
    targets: ["preview"],
    side: "right",
    title: "Regarde ce que ça donne",
    text: "Le bouton rond ou la barre Espace lance la lecture, et le format se choisit dans la même barre (9:16 pour un Reel). En 9:16, garde ton texte dans le cadre rouge : autour, les boutons de Reels et TikTok le cachent.",
  },
  {
    id: "timeline",
    targets: ["timeline"],
    panel: "timeline",
    side: "top",
    title: "La timeline, c’est ton montage",
    text: "Ta vidéo se lit de gauche à droite et chaque bloc est un clip. La ligne verticale, c’est la tête de lecture : clique sur la règle des secondes pour la déplacer. Avec les loupes à droite, tu zoomes pour être précis.",
  },
  {
    id: "cut",
    targets: ["cut"],
    side: "top",
    title: "Coupe au bon endroit",
    text: "Mets la tête de lecture là où tu veux couper, puis clique sur « Couper » ou appuie sur la touche S. Pas besoin de sélectionner le clip avant.",
  },
  {
    id: "trim",
    targets: ["timeline-tools"],
    panel: "timeline",
    side: "top",
    title: "Enlève ce qui est en trop",
    text: "Clique sur un clip puis sur la petite corbeille (ou la touche Suppr) pour l’enlever, ou tire sur son bord pour le raccourcir. « Suppression en cascade », deux icônes plus loin, referme aussi le trou. Si tu te trompes, la flèche tout à gauche annule.",
  },
  {
    id: "text",
    targets: ["asset-tabs"],
    panel: "media",
    side: "right",
    title: "Ajoute du texte et des transitions",
    text: "Dans « Texte », « Ajouter un titre » pose un texte à l’endroit de la tête de lecture. Déplace-le directement sur l’image, et double-clique dessus pour écrire. Dans « Transitions », choisis-en une et glisse-la sur le bord d’un clip, là où deux plans se touchent.",
  },
  {
    id: "settings",
    targets: ["inspector"],
    panel: "inspector",
    side: "left",
    title: "Règle ton clip et mets des sous-titres",
    text: "Clique sur un clip et ses réglages arrivent ici : taille, volume, vitesse. Si ton clip a du son, « Ajouter des sous-titres » t’ouvre les sous-titres automatiques. La première fois, il faut télécharger un petit module (environ 300 Mo), et ta vidéo ne quitte jamais ton appareil.",
  },
  {
    id: "export",
    targets: ["export"],
    side: "bottom",
    title: "Récupère ta vidéo",
    text: "Le bouton « Exporter » s’active dès qu’il y a quelque chose sur la timeline. Choisis la qualité, puis « Exporter la vidéo ». Garde l’onglet ouvert le temps que ton appareil la fabrique.",
  },
];

export const PHONE_TOUR_STEPS: readonly TourStep[] = [
  {
    id: "add",
    targets: ["mobile-add"],
    side: "top",
    title: "Ajoute ta vidéo",
    text: "Touche « Ajouter » et choisis une vidéo dans ton téléphone. Elle se pose toute seule sur la timeline, et les suivantes se rangent à la suite.",
  },
  {
    id: "scroll",
    targets: ["timeline"],
    panel: "timeline",
    side: "top",
    title: "Fais défiler avec ton doigt",
    text: "Glisse la timeline avec ton doigt pour avancer ou reculer dans ta vidéo. La ligne blanche au milieu, c’est l’endroit où tu es. Pince avec deux doigts pour zoomer.",
  },
  {
    id: "split",
    targets: ["mobile-split"],
    side: "top",
    title: "Coupe et enlève",
    text: "Mets l’endroit à couper sous la ligne blanche, puis touche « Couper ». Ensuite, touche le morceau en trop dans la timeline et « Supprimer » apparaît en bas.",
  },
  {
    id: "captions",
    targets: ["mobile-captions"],
    side: "top",
    title: "Mets des sous-titres",
    text: "« Sous-titres » les écrit à partir du son de ta vidéo. La première fois, il faut télécharger un petit module (environ 100 Mo, plutôt en wifi). Après, touche « Créer les sous-titres du clip ».",
  },
  {
    id: "media",
    targets: ["mobile-media"],
    side: "top",
    title: "Retrouve tes fichiers et le texte",
    text: "« Médias » garde tout ce que tu as importé. C’est aussi là que tu trouves « Texte » : « Ajouter un titre » pose un titre à l’endroit où tu es. « ← Timeline », en haut, te ramène au montage. Là, déplace ton titre au doigt sur l’image, et touche-le pour écrire.",
  },
  {
    id: "save",
    targets: ["mobile-export"],
    side: "bottom",
    title: "Récupère ta vidéo",
    text: "Touche « Exporter », choisis 720p ou 1080p, puis « Enregistrer la vidéo ». Garde l’écran allumé et reste sur la page le temps que ton téléphone la fabrique.",
  },
];

export const tourSteps = (phone: boolean): readonly TourStep[] =>
  phone ? PHONE_TOUR_STEPS : DESKTOP_TOUR_STEPS;
