/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { useEffect } from 'react';
import {
  createFrontendModule,
  type IdentityApi,
} from '@backstage/frontend-plugin-api';
import {
  SignInPageBlueprint,
  type SignInPageProps,
} from '@backstage/plugin-app-react';

/**
 * Signs in a local guest as soon as the shell mounts.
 *
 * Dynamic frontend plugins are fetched without credentials. Skipping the auth
 * and catalog backends keeps host startup out of the plugin-load measurement.
 */
const guestIdentity: IdentityApi = {
  async getProfileInfo() {
    return {
      displayName: 'Guest',
      email: 'guest@example.com',
    };
  },
  async getBackstageIdentity() {
    return {
      type: 'user',
      userEntityRef: 'user:development/guest',
      ownershipEntityRefs: ['user:development/guest'],
    };
  },
  async getCredentials() {
    return {};
  },
  async signOut() {},
};

function ImmediateGuestSignIn({ onSignInSuccess }: SignInPageProps) {
  useEffect(() => {
    onSignInSuccess(guestIdentity);
  }, [onSignInSuccess]);

  return null;
}

export const immediateGuestSignInModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    SignInPageBlueprint.make({
      name: 'immediate-guest',
      params: {
        loader: async () => ImmediateGuestSignIn,
      },
    }),
  ],
});
