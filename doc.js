// Fonction Vercel : télécharge le Google Doc en PDF et le renvoie à la page.
// Le document doit être partagé : « Tous les utilisateurs disposant du lien » (lecteur).
const DOC_ID = '1b9eZNFb9RCHUMCuhjr9-aUPv0sAmUiP6wlG0fKoZvmw';

module.exports = async (req, res) => {
  try {
    const r = await fetch('https://docs.google.com/document/d/' + DOC_ID + '/export?format=pdf', { redirect: 'follow' });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || type.indexOf('pdf') === -1) {
      res.status(403).send('Document inaccessible : partagez-le avec « Tous les utilisateurs disposant du lien » (lecteur).');
      return;
    }
    let title = 'Document';
    const cd = r.headers.get('content-disposition') || '';
    let m = cd.match(/filename\*=UTF-8''([^;]+)/i);
    if (m) {
      try { title = decodeURIComponent(m[1]); } catch (e) {}
    } else {
      m = cd.match(/filename="([^"]+)"/i);
      if (m) title = m[1];
    }
    title = title.replace(/\.pdf$/i, '');
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Doc-Title', encodeURIComponent(title));
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buf);
  } catch (e) {
    res.status(500).send('Erreur serveur : ' + e.message);
  }
};
