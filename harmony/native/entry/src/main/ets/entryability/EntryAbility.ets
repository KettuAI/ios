/**
 * Copyright (c) 2025 Huawei Technologies Co., Ltd.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { AbilityConstant, Want } from '@kit.AbilityKit';
import {RNAbility} from '@rnoh/react-native-openharmony';

export default class EntryAbility extends RNAbility {
  override onCreate(want: Want, launchParam?: AbilityConstant.LaunchParam) {
    // What a test run starts the app with: aa start ... --ps launched demo
    AppStorage.setOrCreate('launched', `${want.parameters?.['launched'] ?? ''}`);
    super.onCreate(want, launchParam);
  }

  override getPagePath() {
    return 'pages/Index';
  }

  override getRNOHWorkerScriptUrl() {
    return "entry/ets/workers/RNOHWorker.ets"
  }
}
