export async function uploadSelectedMedia(form, api) {
  const file = form.querySelector('input[name="media_file"]')?.files?.[0];
  if (!file) return null;
  if (file.size > 5_000_000) throw new Error('A imagem deve ter até 5 MB');
  const license = form.querySelector('select[name="media_license"]')?.value;
  const attribution = form.querySelector('input[name="attribution"]')?.value || '';
  if (!license) throw new Error('Informe a licença ou titularidade da mídia');
  const data = await new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo'));
    reader.readAsDataURL(file);
  });
  return api('/media','POST',{base64:String(data).split(',')[1],mime:file.type,license,attribution});
}

export const mediaFields = `<label class="full">Imagem ou GIF (até 5 MB)<input type="file" name="media_file" accept="image/png,image/jpeg,image/webp,image/gif"></label><label>Direito de uso<select name="media_license"><option value="own">Imagem própria</option><option value="cc0">CC0 / domínio público</option><option value="cc-by">CC BY (com atribuição)</option></select></label><label>Atribuição, se CC BY<input name="attribution" placeholder="Autor e fonte"></label>`;
