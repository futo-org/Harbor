import { IconButton } from '@/src/common/components/primitives/IconButton';

interface BackButtonProps {
  onPress: () => void;
  overlay?: boolean;
}

export function BackButton({ onPress, overlay = false }: BackButtonProps) {
  return (
    <IconButton
      icon="arrowBack"
      variant={overlay ? 'overlay' : 'filled'}
      onPress={onPress}
    />
  );
}
