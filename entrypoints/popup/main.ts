import { enabledSetting } from '@/utils/settings';

const checkbox = document.querySelector<HTMLInputElement>('#enabled')!;

checkbox.checked = await enabledSetting.getValue();
checkbox.addEventListener('change', () =>
  enabledSetting.setValue(checkbox.checked),
);
