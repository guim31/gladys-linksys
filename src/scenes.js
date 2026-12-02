// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+). The reboot
// does nothing unless "Allow commands" is ticked in the configuration: the
// integration never changes anything else in the router.
// -----------------------------------------------------------------------------

export const SCENE_ACTIONS = {
  async reboot_router(hub) {
    await hub.reboot();
    return undefined;
  },
};
