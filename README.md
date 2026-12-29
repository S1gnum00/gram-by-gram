# Gram by gram

A calorie diary for the phone that works without internet. Scan a barcode or a nutrition label, type the grams, see the exact kcal.

- No account and no server. Foods and diary stay in the browser's storage on the device; use **Me > Save backup** to keep a copy.
- Barcodes are read on the device. A new code is looked up in [Open Food Facts](https://world.openfoodfacts.org) (Open Database License); only the barcode number is sent.
- Labels are read on the device (Dutch, English, German and French tables).

Install on iPhone: open the page in Safari, Share, Add to Home Screen.

Before a commit run `python release.py`, so installed copies get the update.

Libraries in `vendor/`: [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) 3.1.9 (MIT), [Tesseract.js](https://github.com/naptha/tesseract.js) 7.0.0 and tesseract.js-core 7.0.0 (Apache-2.0), Tesseract language data for Dutch and English (Apache-2.0). Their licences are next to them.
