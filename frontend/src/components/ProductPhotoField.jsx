import React, { useRef, useState } from 'react';
import { Camera, ChevronDown, Trash2 } from 'lucide-react';
import { compressProductPhoto } from '../utils/imageCompress';

export default function ProductPhotoField({
  imageUrl,
  emoji,
  emojis = [],
  isGu = false,
  onImageChange,
  onEmojiChange,
}) {
  const inputRef = useRef(null);
  const [showEmojis, setShowEmojis] = useState(false);
  const [photoErr, setPhotoErr] = useState('');

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoErr('');
    try {
      const dataUrl = await compressProductPhoto(file);
      onImageChange?.(dataUrl);
    } catch (err) {
      setPhotoErr(err?.message || 'Could not load photo');
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F4F6F8] border border-[#E4E8EC]">
        <div className="flex items-center gap-2.5 min-w-0">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt="Product preview"
              className="w-12 h-12 rounded-lg object-cover bg-white border border-[#DCE2E7] shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-lg bg-white border border-[#DCE2E7] flex items-center justify-center text-2xl shrink-0">
              {emoji || '🛒'}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-[#0F1F24] truncate">
              {imageUrl
                ? isGu
                  ? 'અસલી વસ્તુનો ફોટો (Saved)'
                  : 'Real Product Photo Ready'
                : isGu
                ? 'વસ્તુનો ફોટો / આઇકન'
                : 'Product Photo or Icon'}
            </div>
            <div className="text-[10px] text-[#5B6B73]">
              {imageUrl
                ? isGu
                  ? 'બારકોડ અથવા કેમેરાથી લીધેલો ફોટો કાર્ડમાં દેખાશે.'
                  : 'Real image will appear on POS & Store cards.'
                : isGu
                ? 'બારકોડ સ્કેનથી આપમેળે આવશે અથવા ફોટો પાડો.'
                : 'Auto-filled on barcode scan, or take a photo.'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-[#DCE2E7] hover:border-[#E9631A] text-[11px] font-semibold text-[#0F1F24] inline-flex items-center gap-1"
          >
            <Camera className="w-3.5 h-3.5 text-[#E9631A]" />
            <span>{imageUrl ? (isGu ? 'બદલો' : 'Change') : isGu ? 'ફોટો લો' : 'Photo'}</span>
          </button>
          {imageUrl && (
            <button
              type="button"
              onClick={() => onImageChange?.('')}
              title="Remove photo and use icon"
              className="p-1.5 rounded-lg bg-white border border-[#DCE2E7] text-[#B91C1C] hover:bg-[#FEF2F2]"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFile}
        className="hidden"
      />

      {photoErr && <div className="text-[10px] text-[#B91C1C] font-medium">{photoErr}</div>}

      {emojis.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowEmojis((v) => !v)}
            className="text-[10px] font-semibold text-[#5B6B73] hover:text-[#0F1F24] inline-flex items-center gap-1"
          >
            <span>
              {isGu ? `ફૉલબેક આઇકન (${emoji || '🛒'}) બદલો` : `Fallback Icon (${emoji || '🛒'})`}
            </span>
            <ChevronDown className={`w-3 h-3 transition-transform ${showEmojis ? 'rotate-180' : ''}`} />
          </button>
          {showEmojis && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {emojis.map((em) => (
                <button
                  type="button"
                  key={em}
                  onClick={() => {
                    onEmojiChange?.(em);
                    setShowEmojis(false);
                  }}
                  className={`w-7 h-7 rounded-md border text-sm ${
                    emoji === em ? 'border-[#E9631A] bg-[#FFF8F4]' : 'border-[#E4E8EC]'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
