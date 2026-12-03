function hangingTextHeightMm(widthMm,form={}){
 return widthMm>=1500&&Number(form.hangingTextHeightMm)!==40?70:40;
}

module.exports={hangingTextHeightMm};
