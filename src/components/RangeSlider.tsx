import React from 'react';

interface RangeSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  precision?: number;
  onChange: (value: number) => void;
}

export const RangeSlider: React.FC<RangeSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  precision,
  onChange,
}) => {
  const decimals =
    precision !== undefined
      ? precision
      : step < 0.01
        ? 3
        : step < 0.1
          ? 2
          : step < 1
            ? 1
            : 0;

  return (
    <label className="slider-field">
      <div className="slider-top">
        <span className="slider-label">{label}</span>
        <span className="slider-value">
          {value.toFixed(decimals)}
          {unit}
        </span>
      </div>
      <input
        className="slider-input"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
};
