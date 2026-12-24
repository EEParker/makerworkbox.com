// Orca rejects Bambu's automatic (-1) raft expansion even with rafts off.
export function normalizeProfile(profile) {
  if (profile.raft_layers === '0' && profile.raft_first_layer_expansion === '-1')
    profile.raft_first_layer_expansion = '0';
  return profile;
}
