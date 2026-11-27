/** Adresse d'un fichier de public/ : chaque morceau du chemin est encodé (espaces, accents, #, %…). */
export const urlMedia = (chemin: string) => "/" + chemin.replace(/^\//, "").split("/").map(encodeURIComponent).join("/");
