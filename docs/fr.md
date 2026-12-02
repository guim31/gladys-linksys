# Linksys

Suivez votre routeur **Linksys** depuis Gladys Assistant : qui est à la maison, l'état de votre
connexion Internet et les appareils connectés en ce moment. Fonctionne avec les routeurs Linksys
Smart Wi-Fi (séries EA, WRT et MR) et les systèmes mesh Velop. Tout reste sur votre réseau local :
l'intégration parle au routeur par JNAP, l'interface locale qu'utilisent sa page web et son
application, sans le cloud Linksys.

Développée sans le matériel : vos retours sont les bienvenus, sur
[les issues du projet](https://github.com/guim31/gladys-linksys/issues). Cette intégration n'est pas
affiliée à Linksys.

## Présentation

- **Présence** : chaque appareil choisi (un téléphone, un portable, un NAS en câble) devient un
  capteur de présence, présent tant que le routeur le voit connecté, en Wi-Fi, par câble ou sur un
  nœud Velop ; avec l'heure à laquelle il a été vu pour la dernière fois, son adresse IP et sa bande
  Wi-Fi.
- **Routeur** : Internet connecté, adresse IP WAN, version du firmware, appareils connectés.
- **Scènes** : un appareil suivi est arrivé ou parti, Internet coupé et rétabli.
- **Commande, désactivée par défaut** : le redémarrage du routeur.
- **Widgets** : le routeur, et les appareils présents.

## Prérequis

- Un routeur Linksys Smart Wi-Fi (EA6350, EA7500, EA8300, EA9500, WRT3200ACM, MR9600…) ou un
  système Velop (WHW01, WHW03, MX4200…), avec un mot de passe d'administration local.
- Gladys Assistant 5.1 ou plus récent, sur le même réseau local que le routeur.
- L'adresse **locale** du routeur, du nœud principal pour un Velop (ex. `192.168.1.1`).
- Le **mot de passe d'administration** du routeur : celui que demande son interface web locale, pas
  le mot de passe de votre compte cloud Linksys. Sur un Velop installé avec la seule application,
  définissez-le dans l'application (**Paramètres Wi-Fi → Avancé → Mot de passe du routeur**, selon la
  version).

## Configuration

Dans Gladys : **Intégrations → Linksys → Configuration**.

| Champ                          | Quoi saisir                                                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Adresse du routeur             | L'adresse IP locale du routeur, avec `:port` si besoin. Écrivez `https://` devant pour passer en HTTPS.         |
| Mot de passe d'administration  | Le mot de passe d'administration du routeur. Le nom d'utilisateur est toujours `admin`.                         |
| Intervalle de rafraîchissement | 10 s, 15 s, 30 s (par défaut) ou 1 minute.                                                                      |
| Délai de départ (minutes)      | Un appareil qui n'est plus vu compte comme absent après ce délai (5 minutes par défaut, de 0 à 60).             |
| Autoriser les commandes        | Désactivé par défaut. Permet aux scènes et au widget de redémarrer le routeur.                                  |
| Langue des noms                | La langue des noms d'appareils et de fonctionnalités, fixés quand un appareil est ajouté (français par défaut). |

Cliquez ensuite sur **Tester la connexion** : le rapport donne le modèle et le firmware, l'état
d'Internet avec l'adresse WAN, les appareils connectés et connus, et si le firmware donne les
connexions Wi-Fi en cours.

## Appareils

Ouvrez l'onglet **Découverte** de l'intégration : le routeur d'abord, puis tous les appareils que le
routeur connaît (les connectés d'abord). Ajoutez ceux que vous voulez suivre. Un appareil connu avec
un câble et une interface Wi-Fi (un portable) apparaît deux fois, avec « (câble) » et « (Wi-Fi) » :
chacun est présent pour son compte.

### Le routeur

| Fonctionnalité      | Valeurs                                                                                |
| ------------------- | -------------------------------------------------------------------------------------- |
| Internet connecté   | 1 quand le port Internet du routeur est connecté, 0 sinon.                             |
| Adresse IP WAN      | L'adresse du port Internet (une adresse privée quand le routeur est derrière une box). |
| Version du firmware | ex. `2.0.8.194281`.                                                                    |
| Appareils connectés | Appareils connectés en ce moment, nœuds Velop exclus.                                  |

### Appareils du réseau (présence)

| Fonctionnalité           | Valeurs                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Présence                 | 1 si présent, 0 si absent.                                                                                  |
| Vu pour la dernière fois | Date et heure où il a été vu pour la dernière fois ; s'il est présent, elle avance tous les quarts d'heure. |
| Adresse IP               | Sa dernière adresse IP.                                                                                     |
| Bande Wi-Fi              | `2.4 GHz`, `5 GHz` ou `6 GHz`, ou `Câble` pour un appareil filaire.                                         |

Un appareil est présent tant que le routeur liste une connexion pour lui. Il devient absent une fois
le délai de départ écoulé depuis la dernière fois qu'il a été vu : un téléphone en veille quitte le
Wi-Fi quelques minutes sans quitter la maison. Quand le routeur ne peut pas être lu, personne n'est
déclaré absent.

Rien n'est un interrupteur : le redémarrage passe par une action de scène et le widget, pour qu'un
assistant vocal ne coupe jamais le réseau.

## Widgets

- **Routeur Linksys** : les appareils connectés, Internet avec l'adresse WAN, le modèle et le
  firmware. Avec **Autoriser les commandes**, un bouton **Redémarrer** avec confirmation ; un réglage
  du widget le masque.
- **Appareils présents** : les appareils suivis avec le nom que vous leur avez donné dans Gladys,
  présents d'abord, avec le temps écoulé depuis leur départ. Son réglage les montre tous ou les
  présents seulement.

## Déclencheurs de scène

| Déclencheur      | Quand                                                         | Filtre et variables                                                                                                          |
| ---------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Appareil arrivé  | Un appareil suivi est de nouveau vu après une absence.        | Filtre : l'appareil (vide : n'importe lequel). Variables : nom de l'appareil, adresse MAC, adresse IP, bande Wi-Fi ou câble. |
| Appareil parti   | Un appareil suivi n'a plus été vu pendant le délai de départ. | Filtre : l'appareil (vide : n'importe lequel). Variables : nom de l'appareil, adresse MAC, vu pour la dernière fois.         |
| Internet coupé   | Le port Internet du routeur n'est plus connecté.              | État WAN (`Disconnected`, `Connecting`).                                                                                     |
| Internet rétabli | Le port Internet est de nouveau connecté.                     | Durée de la coupure (minutes), adresse IP WAN.                                                                               |

À la différence de l'état de présence d'un appareil, les deux déclencheurs de présence valent pour
« n'importe quel appareil suivi » et donnent son nom aux actions (un message
« {{triggerEvent.data.device_name}} est arrivé »). Ils ne se déclenchent jamais au démarrage de
l'intégration ni à l'ajout d'un appareil.

## Actions de scène

- **Redémarrer le routeur Linksys** : nécessite **Autoriser les commandes**. Le réseau est coupé deux
  à trois minutes ; pour un Velop, tout le mesh redémarre.

## Actions de configuration

- **Tester la connexion** : relit tout et donne le rapport décrit dans la section Configuration ; un
  échec s'affiche en rouge avec sa raison.

## Exemples de scènes

- **Bienvenue** : sur « Appareil arrivé » filtré sur un téléphone, allumer l'entrée après le coucher
  du soleil.
- **Plus personne** : sur « Appareil parti », quand tous les téléphones suivis sont absents, éteindre
  les lumières et armer l'alarme.
- **Coupure** : sur « Internet coupé », envoyer une notification locale ; sur « Internet rétabli »,
  envoyer « Internet revenu après {{triggerEvent.data.down_minutes}} min ».
- **Redémarrage hebdomadaire** : chaque lundi à 4 h, redémarrer le routeur.

## Usage du réseau

- Trois petites requêtes au routeur par intervalle de rafraîchissement (liste des appareils, état
  WAN, connexions en cours), sur son interface locale, plus le modèle et le firmware toutes les six
  heures. Aucun quota, aucun cloud, aucune donnée envoyée hors de votre réseau.
- Un firmware sans les connexions en cours n'est interrogé qu'une fois : la bande Wi-Fi vient alors
  de la liste des appareils.
- Rien n'est stocké dans `/data`.

## Dépannage

- **« Le routeur ne répond pas à cette adresse »** : vérifiez l'adresse IP locale, et que Gladys est
  sur le même réseau.
- **« Pas d'interface Linksys JNAP à cette adresse »** : l'adresse désigne un autre appareil (une
  box, un nœud Velop secondaire), ou le routeur est en mode pont.
- **« Mot de passe d'administration refusé par le routeur »** : vérifiez le mot de passe local ;
  l'intégration réessaie toutes les cinq minutes, car le routeur retarde les vérifications après
  plusieurs échecs.
- **Un téléphone apparaît absent alors qu'il est là** : augmentez le délai de départ ; certains
  téléphones mettent leur Wi-Fi en veille longtemps.
- Plus de détails dans les logs de l'intégration avec `LOG_LEVEL=debug`.

## Limites

- Développée sans le matériel : testée contre des réponses reconstruites d'après les formats publiés
  par des projets libres, pas encore sur un vrai routeur.
- HTTP simple par défaut sur le réseau local : le mot de passe d'administration circule dans chaque
  requête, comme avec la page web du routeur. Utilisez `https://` si votre routeur le propose
  (certificat non vérifié).
- Sur certains firmwares, le routeur liste un appareil comme connecté un peu après son départ : le
  délai de départ l'absorbe.
- Pas de trafic par appareil, pas de commande du Wi-Fi invité ni du contrôle parental : la seule
  commande est le redémarrage.

## Retours

Questions, un modèle qui répond autrement, une idée :
[github.com/guim31/gladys-linksys/issues](https://github.com/guim31/gladys-linksys/issues).
