// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-11, AC-bgr-23) — the
// install form decides whether this Play can install database servers:
//
// - `image`: the release image and the hosted instance (`PLAY_INSTALL_FORM=image`,
//   written by the image's entrypoint). No servers: the panel says why and
//   offers the external connection.
// - `vps`: a VPS installed by the current `install.sh`, with the helper's sockets.
// - `legacy_vps`: a VPS installed before this feature — no sockets yet. The
//   panel asks to run `install.sh` again instead of offering "Instalar".

export type InstallForm = 'vps' | 'image' | 'legacy_vps';

export function installForm(input: { env: Record<string, string | undefined>; helperAvailable: boolean }): InstallForm {
  if (input.env['PLAY_INSTALL_FORM'] === 'image') return 'image';
  return input.helperAvailable ? 'vps' : 'legacy_vps';
}
