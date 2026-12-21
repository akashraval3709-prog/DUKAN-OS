import React, { useRef, useState } from 'react';
import { Camera, ChevronDown, Loader2, Search, Trash2, X } from 'lucide-react';
import { api } from '../api';
import { compressProductPhoto } from '../utils/imageCompress';
import ProductVisual from './ProductVisual';

export default function ProductPhotoField({
  imageUrl,
  nameEn = '',
  nameGu = '',
  category = '',
  emoji,
  emojis = [],
  isGu = false,
  onImageChange,
  onEmojiChange,
}) {
  const inputRef = useRef(null);
  const [showEmojis, setShowEmojis] = useState(false);
  const [photoErr, setPhotoErr] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState(null); // null | array

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoErr('');
    try {
      const dataUrl = await compressProductPhoto(file);
      onImageChange?.(dataUrl);
      setSearchResults(null);
    } catch (err) {
      setPhotoErr(err?.message || 'Could not load photo');
    }
  };

  const handleSearchByName = async () => {
    const query = (nameEn || nameGu || '').trim();
    if (query.length < 2) {
      setPhotoErr(
        isGu
          ? 'ફોટો શોધવા પહેલા ઉપર વસ્તુનું નામ લખો (દા.ત. Chik Shampoo, Lip guard).'
          : 'Enter product name above first (e.g. Chik Shampoo, Lip guard).'
      );
      return;
    }
    setPhotoErr('');
    setSearching(true);
    try {
      const res = await api.searchPhotosByName(query);
      const list = Array.isArray(res?.results) ? res.results : [];
      setSearchResults(list);
      if (list.length === 0) {
        setPhotoErr(
          isGu
            ? `"${query}" માટે અસલી ફોટો ન મળ્યો — સ્માર્ટ બેજ આપમેળે લાગુ છે, અથવા કેમેરાથી ફોટો પાડો.`
            : `No online photo found for "${query}" — smart name badge is active, or snap a camera photo.`
        );
      }
    } catch {
      setPhotoErr(isGu ? 'ફોટો શોધવામાં સમસ્યા આવી. ફરી પ્રયાસ કરો.' : 'Could not search photos right now.');
    } finally {
      setSearching(false);
    }
  };

  const previewProduct = {
    name_en: nameEn,
    name_gu: nameGu,
    category,
    emoji,
    image_url: imageUrl,
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F4F6F8] border border-[#E4E8EC]">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <ProductVisual product={previewProduct} size="thumb" />
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-[#0F1F24] truncate">
              {imageUrl
                ? isGu
                  ? 'અસલી વસ્તુનો ફોટો (Ready)'
                  : 'Real Product Photo Ready'
                : isGu
                ? 'સ્માર્ટ નેમ બેજ (Auto Live)'
                : 'Smart Name Badge (Auto Live)'}
            </div>
            <div className="text-[10px] text-[#5B6B73] truncate">
              {imageUrl
                ? isGu
                  ? 'બિલ, સ્ટોક અને સ્ટોર કાર્ડમાં દેખાશે.'
                  : 'Appears on POS, Cart & Storefront.'
                : isGu
                ? 'નામ મુજબ આપમેળે ઓળખાય તેવો બેજ.'
                : 'Updates live from name — or pick a photo.'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={searching}
            onClick={handleSearchByName}
            className="px-2 py-1.5 rounded-lg bg-[#315762] hover:bg-[#24424B] disabled:opacity-60 text-white text-[10px] font-semibold inline-flex items-center gap-1 transition"
          >
            {searching ? <Loader2 className="w-3 h-3 animate-spin" /> : <Search className="w-3 h-3" />}
            <span>{isGu ? 'ફોટો શોધો' : 'Find Photo'}</span>
          </button>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="px-2 py-1.5 rounded-lg bg-white border border-[#DCE2E7] hover:border-[#E9631A] text-[10px] font-semibold text-[#0F1F24] inline-flex items-center gap-1"
          >
            <Camera className="w-3 h-3 text-[#E9631A]" />
            <span>{imageUrl ? (isGu ? 'બદલો' : 'Cam') : isGu ? 'ફોટો લો' : 'Cam'}</span>
          </button>

          {imageUrl && (
            <button
              type="button"
              onClick={() => onImageChange?.('')}
              title="Remove photo and use Smart Badge"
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

      {Array.isArray(searchResults) && searchResults.length > 0 && (
        <div className="p-2.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] space-y-2">
          <div className="flex items-center justify-between text-[10px] font-bold text-[#166534]">
            <span>{isGu ? 'સાચો ફોટો પસંદ કરો (1-Tap):' : 'Tap a matching photo to apply:'}</span>
            <button type="button" onClick={() => setSearchResults(null)} className="text-[#166534]/75 hover:text-[#166534]">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {searchResults.map((item, i) => (
              <button
                key={`${item.image_url}-${i}`}
                type="button"
                onClick={() => {
                  onImageChange?.(item.image_url);
                  if (item.emoji) onEmojiChange?.(item.emoji);
                  setSearchResults(null);
                }}
                className="p-1.5 rounded-lg bg-white border border-[#DCE2E7] hover:border-[#E9631A] text-left space-y-1 transition"
              >
                <img
                  src={item.image_url}
                  alt={item.name_en}
                  className="w-full h-14 object-contain rounded bg-white"
                  loading="lazy"
                />
                <div className="text-[9px] font-semibold text-[#0F1F24] truncate">{item.name_en}</div>
                <div className="text-[8px] text-[#5B6B73] truncate">{item.source}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {photoErr && <div className="text-[10px] text-[#B91C1C] font-medium">{photoErr}</div>}

      {emojis.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowEmojis((v) => !v)}
            className="text-[10px] font-semibold text-[#5B6B73] hover:text-[#0F1F24] inline-flex items-center gap-1"
          >
            <span>
              {isGu ? `ફૉલબેક આઇકન (${emoji || '🛒'}) બદલો` : `Custom Icon (${emoji || '🛒'})`}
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
